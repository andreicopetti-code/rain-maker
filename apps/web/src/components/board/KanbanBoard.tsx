'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  createOpportunity,
  deleteOpportunity,
  moveOpportunity,
  reorderOpportunities,
  updateOpportunity,
} from '@/app/funil/actions';
import { useFunnelChrome } from '@/lib/funnel/funnel-chrome-context';
import { buildVisibleStages } from '@/lib/funnel/stages';
import { resolveStageId, visibleStages } from '@/lib/funnel/stage-config';
import { isLostStage } from '@/lib/ceo/stage-utils';
import { KanbanColumn } from './KanbanColumn';
import { LostReasonModal } from './LostReasonModal';
import { MobileMoveStageSheet } from './MobileMoveStageSheet';
import { OpportunityModal } from './OpportunityModal';
import {
  AppointmentQuickModal,
  type AppointmentQuickSeed,
} from './AppointmentQuickModal';
import { suggestNextApptDateKey } from '@/lib/appointments/datetime';
import { useIsPaneActive } from '@/lib/nav/pane-activity';
import { useIsMobileShell } from '@/lib/nav/use-is-mobile-shell';
import type { FunnelData, NextAppointment, OrgMember, OpportunityItem } from './types';

type Props = {
  funnel: FunnelData;
  opportunities: OpportunityItem[];
  userRole: string;
  members: OrgMember[];
  currentUserId: string;
  organizationName?: string;
};

// drop target: { stage, beforeId } where beforeId=null means "end of column"
type DropTarget = { stage: string; beforeId: string | null } | null;

/**
 * Memória curta da etapa mobile enquanto a rota ainda é /funil.
 * Evita flash em "Leads" se o board remonta no meio da troca de aba.
 * Ao sair do funil de verdade, limpa — voltar ao Funil recomeça em Leads.
 */
let funnelMobileStageMemory: string | null = null;

function readFunnelStageMemory(stageIds: string[]): string | null {
  if (!funnelMobileStageMemory) return null;
  return stageIds.includes(funnelMobileStageMemory) ? funnelMobileStageMemory : null;
}

export function KanbanBoard({
  funnel,
  opportunities,
  userRole,
  members,
  currentUserId,
  organizationName,
}: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const openedDealRef = useRef<string | null>(null);
  const { search, register, unregister } = useFunnelChrome();
  const isMobile = useIsMobileShell();
  const paneActive = useIsPaneActive();
  const stages = useMemo(() => buildVisibleStages(funnel.stageConfig), [funnel.stageConfig]);
  const allStages = useMemo(() => visibleStages(funnel.stageConfig), [funnel.stageConfig]);

  const [localOpps, setLocalOpps] = useState<OpportunityItem[]>(opportunities);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalStage, setModalStage] = useState(stages[0]?.id ?? funnel.stageConfig[0]?.id ?? '');
  const [editing, setEditing] = useState<OpportunityItem | null>(null);
  const [schedOpp, setSchedOpp] = useState<OpportunityItem | null>(null);
  const [schedExisting, setSchedExisting] = useState<NextAppointment | null | undefined>(undefined);
  const [schedSeed, setSchedSeed] = useState<AppointmentQuickSeed | null>(null);
  const [mobileStageId, setMobileStageId] = useState(() => {
    const fallback = stages[0]?.id ?? funnel.stageConfig[0]?.id ?? '';
    return readFunnelStageMemory(stages.map((s) => s.id)) ?? fallback;
  });
  const [moveOpp, setMoveOpp] = useState<OpportunityItem | null>(null);
  const [nextPrompt, setNextPrompt] = useState<{
    opportunityId: string;
    name: string;
  } | null>(null);
  const [lostMove, setLostMove] = useState<{
    id: string;
    targetStage: string;
    beforeId: string | null;
    dealName: string;
  } | null>(null);
  const [, startTransition] = useTransition();
  const boardRef = useRef<HTMLDivElement>(null);
  const ignoreBoardScrollSync = useRef(false);
  const mobileStageIdRef = useRef(mobileStageId);
  mobileStageIdRef.current = mobileStageId;
  const stagesRef = useRef(stages);
  stagesRef.current = stages;
  const pendingScrollStageRef = useRef<string | null>(null);

  useEffect(() => {
    funnelMobileStageMemory = mobileStageId || null;
  }, [mobileStageId]);

  useEffect(() => {
    return () => {
      const stageId = mobileStageIdRef.current;
      // Só conserva se a URL ainda for funil (remount na mesma visita).
      // Ao ir para outra aba, zera — próximo Funil abre em Leads.
      queueMicrotask(() => {
        if (typeof window !== 'undefined' && window.location.pathname.startsWith('/funil')) {
          funnelMobileStageMemory = stageId || null;
        } else {
          funnelMobileStageMemory = null;
        }
      });
    };
  }, []);

  useEffect(() => {
    if (!stages.some((s) => s.id === mobileStageId)) {
      const remembered = readFunnelStageMemory(stages.map((s) => s.id));
      setMobileStageId(remembered ?? stages[0]?.id ?? '');
    }
  }, [stages, mobileStageId]);

  function scrollBoardToStage(stageId: string, behavior: ScrollBehavior = 'auto') {
    const board = boardRef.current;
    if (!board) return;
    const idx = stagesRef.current.findIndex((s) => s.id === stageId);
    if (idx < 0) return;
    const width = board.clientWidth;
    // Largura 0 (layout no meio da troca de aba) — não zerar scroll para "Leads".
    if (width <= 0) {
      pendingScrollStageRef.current = stageId;
      return;
    }
    pendingScrollStageRef.current = null;
    ignoreBoardScrollSync.current = true;
    const left = idx * width;
    if (typeof board.scrollTo === 'function') {
      board.scrollTo({ left, behavior });
    } else {
      board.scrollLeft = left;
    }
    window.setTimeout(() => {
      ignoreBoardScrollSync.current = false;
    }, behavior === 'smooth' ? 320 : 32);
  }

  function selectMobileStage(stageId: string) {
    setMobileStageId(stageId);
    funnelMobileStageMemory = stageId;
    scrollBoardToStage(stageId, 'auto');
  }

  useEffect(() => {
    // Pane inativo no keep-alive: sem listeners globais (evita degradar com o uso).
    if (!isMobile || !paneActive) return;
    const board = boardRef.current;
    if (!board) return;
    let raf = 0;

    function syncFromScroll() {
      if (ignoreBoardScrollSync.current || !board) return;
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        const width = board.clientWidth;
        if (width <= 0) return;
        const idx = Math.round(board.scrollLeft / width);
        const list = stagesRef.current;
        const stage = list[Math.max(0, Math.min(list.length - 1, idx))];
        if (stage && stage.id !== mobileStageIdRef.current) {
          setMobileStageId(stage.id);
        }
      });
    }

    function flushPendingScroll() {
      const pending = pendingScrollStageRef.current;
      if (!pending || !board || board.clientWidth <= 0) return;
      scrollBoardToStage(pending, 'auto');
    }

    board.addEventListener('scroll', syncFromScroll, { passive: true });
    window.addEventListener('resize', flushPendingScroll);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(flushPendingScroll) : null;
    ro?.observe(board);
    return () => {
      board.removeEventListener('scroll', syncFromScroll);
      window.removeEventListener('resize', flushPendingScroll);
      ro?.disconnect();
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [isMobile, paneActive]);

  // Ao entrar no modo mobile / mudar lista de estágios / voltar à aba, alinhar coluna.
  useEffect(() => {
    if (!isMobile || !paneActive || !mobileStageId) return;
    scrollBoardToStage(mobileStageId, 'auto');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- realinha no shell/estágios/ativação
  }, [isMobile, paneActive, stages]);

  function dealDisplayName(opp: OpportunityItem) {
    return opp.contact?.company || opp.contact?.name || opp.title;
  }

  function openSchedule(
    opp: OpportunityItem,
    existing?: NextAppointment,
    seed?: AppointmentQuickSeed | null,
  ) {
    setNextPrompt(null);
    setSchedOpp(opp);
    setSchedExisting(existing);
    setSchedSeed(seed ?? null);
  }

  function openNextFromPrompt(prompt: { opportunityId: string; name: string }) {
    const opp = localOpps.find((o) => o.id === prompt.opportunityId);
    if (!opp) {
      setNextPrompt(null);
      return;
    }
    openSchedule(opp, undefined, {
      tipo: 'followup',
      date: suggestNextApptDateKey(),
      headline: 'Próximo compromisso',
    });
  }

  function closeSchedule() {
    setSchedOpp(null);
    setSchedExisting(undefined);
    setSchedSeed(null);
  }

  // sync when server refreshes (but not during active drag)
  useMemo(() => {
    if (!draggingId) setLocalOpps(opportunities);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opportunities]);

  useEffect(() => {
    const dealId = searchParams.get('deal');
    if (!dealId || openedDealRef.current === dealId) return;
    const opp = opportunities.find((o) => o.id === dealId);
    if (!opp) return;
    openedDealRef.current = dealId;
    setEditing(opp);
    setModalStage(resolveStageId(opp.stage, funnel.stageConfig));
    setModalOpen(true);
  }, [searchParams, opportunities, funnel.stageConfig]);

  useEffect(() => {
    const defaultStage = stages[0]?.id ?? funnel.stageConfig[0]?.id ?? '';
    register({
      funnelId: funnel.id,
      stageConfig: funnel.stageConfig,
      userRole,
      currentUserId,
      stages: stages.map((s) => ({ id: s.id, label: s.label })),
      defaultStage,
      onOpenNewDeal: (stageId) => openCreate(stageId),
    });
    return unregister;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stages, funnel.stageConfig, funnel.id, userRole, currentUserId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = localOpps;
    if (q) {
      list = list.filter(
        (o) =>
          o.title.toLowerCase().includes(q) ||
          (o.description ?? '').toLowerCase().includes(q) ||
          (o.contact?.name ?? '').toLowerCase().includes(q) ||
          (o.contact?.company ?? '').toLowerCase().includes(q),
      );
    }
    return list;
  }, [localOpps, search]);

  const byStage = useMemo(() => {
    const map = new Map<string, OpportunityItem[]>();
    for (const stage of stages) map.set(stage.id, []);
    for (const opp of filtered) {
      const stageId = resolveStageId(opp.stage, funnel.stageConfig);
      const list = map.get(stageId) ?? [];
      list.push({ ...opp, stage: stageId });
      map.set(stageId, list);
    }
    return map;
  }, [filtered, stages, funnel.stageConfig]);

  function openCreate(stage: string) {
    setEditing(null);
    setModalStage(stage);
    setModalOpen(true);
  }

  function openEdit(opp: OpportunityItem) {
    setEditing(opp);
    setModalStage(resolveStageId(opp.stage, funnel.stageConfig));
    setModalOpen(true);
  }

  function handleCardDelete(id: string) {
    const prevOpps = localOpps;
    setLocalOpps((prev) => prev.filter((o) => o.id !== id));
    startTransition(async () => {
      try {
        await deleteOpportunity(id);
        router.refresh();
      } catch (err) {
        setLocalOpps(prevOpps);
        alert(err instanceof Error ? err.message : 'Erro ao excluir deal');
      }
    });
  }

  function applyMove(
    id: string,
    target: { stage: string; beforeId: string | null },
    lostReason?: string,
  ) {
    const prevOpps = localOpps;
    const draggedOpp = localOpps.find((o) => o.id === id);
    if (!draggedOpp) return;

    const targetStage = target.stage;
    const sameStage = draggedOpp.stage === targetStage;

    const stageOpps = localOpps
      .filter((o) => o.stage === targetStage && o.id !== id)
      .slice();

    const insertIdx = target.beforeId
      ? stageOpps.findIndex((o) => o.id === target.beforeId)
      : stageOpps.length;

    const idx = insertIdx < 0 ? stageOpps.length : insertIdx;
    stageOpps.splice(idx, 0, {
      ...draggedOpp,
      stage: targetStage,
      lost_reason: lostReason ?? draggedOpp.lost_reason,
    });

    const updatedStage = stageOpps.map((o, i) => ({ ...o, sort_order: i }));
    const newOpps = localOpps
      .filter((o) => o.stage !== targetStage && o.id !== id)
      .concat(updatedStage);

    setLocalOpps(newOpps);

    const prevById = new Map(prevOpps.map((o) => [o.id, o]));
    const orderUpdates = updatedStage
      .map((o) => ({ id: o.id, sort_order: o.sort_order ?? 0 }))
      .filter((u) => {
        const prev = prevById.get(u.id);
        return !prev || prev.stage !== targetStage || (prev.sort_order ?? 0) !== u.sort_order;
      });

    startTransition(async () => {
      try {
        if (!sameStage) {
          await moveOpportunity(id, funnel.stageConfig, targetStage, lostReason);
        }
        if (orderUpdates.length > 0) {
          await reorderOpportunities(orderUpdates);
        }
        router.refresh();
      } catch (err) {
        setLocalOpps(prevOpps);
        alert(err instanceof Error ? err.message : 'Erro ao mover deal');
      }
    });
  }

  function handleDrop() {
    if (!draggingId || !dropTarget) {
      setDraggingId(null);
      setDropTarget(null);
      return;
    }

    const id = draggingId;
    const target = dropTarget;
    const draggedOpp = localOpps.find((o) => o.id === id);

    setDraggingId(null);
    setDropTarget(null);

    if (!draggedOpp) return;

    if (isLostStage(target.stage, funnel.stageConfig) && draggedOpp.stage !== target.stage) {
      const dealName =
        draggedOpp.contact?.company ||
        draggedOpp.contact?.name ||
        draggedOpp.title;
      setLostMove({
        id,
        targetStage: target.stage,
        beforeId: target.beforeId,
        dealName,
      });
      return;
    }

    applyMove(id, target);
  }

  function confirmLostMove(reason: string) {
    if (!lostMove) return;
    const { id, targetStage, beforeId } = lostMove;
    setLostMove(null);
    applyMove(id, { stage: targetStage, beforeId }, reason);
  }

  function requestMobileMove(opp: OpportunityItem) {
    setMoveOpp(opp);
  }

  function confirmMobileMove(targetStage: string) {
    if (!moveOpp) return;
    const opp = moveOpp;
    setMoveOpp(null);
    if (opp.stage === targetStage) return;

    if (isLostStage(targetStage, funnel.stageConfig)) {
      setLostMove({
        id: opp.id,
        targetStage,
        beforeId: null,
        dealName: dealDisplayName(opp),
      });
      return;
    }

    applyMove(opp.id, { stage: targetStage, beforeId: null });
    selectMobileStage(targetStage);
  }

  const isAdmin = userRole === 'admin';
  const showMemberEmptyHint = !isAdmin && opportunities.length === 0;

  return (
    <div className="board-main board-main--touch">
      {showMemberEmptyHint && (
        <div
          className="board-member-hint"
        >
          Você está em <strong>{organizationName ?? 'sua equipe'}</strong> como membro.
          Só aparecem negócios sob sua responsabilidade — use <strong>+ Novo deal</strong> para cadastrar o primeiro.
        </div>
      )}
      <div
        ref={boardRef}
        className="board board--touch"
      >
        {stages.map((stage) => (
          <div
            key={stage.id}
            className="board-stage-slide"
            data-stage-id={stage.id}
            data-testid={`funnel-stage-${stage.id}`}
          >
            <KanbanColumn
              stage={stage}
              stageConfig={funnel.stageConfig}
              opportunities={byStage.get(stage.id) ?? []}
              draggingId={draggingId}
              dropTarget={dropTarget}
              touchMode={isMobile}
              onDragStart={setDraggingId}
              onDragEnd={() => { setDraggingId(null); setDropTarget(null); }}
              onSetDropTarget={setDropTarget}
              onDrop={handleDrop}
              onCardClick={openEdit}
              onCardDelete={handleCardDelete}
              onCardSchedule={(opp, existing) => openSchedule(opp, existing)}
              onCardMove={requestMobileMove}
            />
          </div>
        ))}
      </div>

      <button
        type="button"
        className="funnel-fab"
        aria-label="Novo deal"
        data-testid="funnel-fab"
        onClick={() => openCreate(mobileStageId || stages[0]?.id || '')}
      >
        +
      </button>

      {schedOpp && (
        <AppointmentQuickModal
          key={`${schedOpp.id}-${schedExisting?.id ?? 'new'}-${schedSeed?.date ?? ''}`}
          opportunityId={schedOpp.id}
          opportunityName={dealDisplayName(schedOpp)}
          existing={schedExisting ?? undefined}
          seed={schedSeed}
          onClose={closeSchedule}
          onSaved={(appt, meta) => {
            const oppId = schedOpp.id;
            const name = dealDisplayName(schedOpp);
            setLocalOpps((prev) =>
              prev.map((o) =>
                o.id === oppId
                  ? {
                      ...o,
                      next_appointment: appt ?? null,
                      ...(meta?.activityAt ? { updated_at: meta.activityAt } : {}),
                    }
                  : o,
              ),
            );
            closeSchedule();

            if (meta?.scheduleNext) {
              const opp = localOpps.find((o) => o.id === oppId) ?? schedOpp;
              // Defer so the done-modal unmounts before opening create
              queueMicrotask(() => {
                openSchedule(
                  { ...opp, next_appointment: appt ?? null },
                  undefined,
                  {
                    tipo: 'followup',
                    date: suggestNextApptDateKey(),
                    headline: 'Próximo compromisso',
                  },
                );
              });
            } else if (meta?.activityAt && !appt) {
              // Only prompt when the deal has no remaining open appointment
              setNextPrompt({ opportunityId: oppId, name });
            }

            startTransition(() => router.refresh());
          }}
        />
      )}

      {nextPrompt && (
        <div className="overlay open" onClick={() => setNextPrompt(null)}>
          <div className="modal" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <div className="modal-title">Compromisso concluído</div>
                <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 4 }}>
                  Agendar o próximo com{' '}
                  <strong style={{ color: 'var(--text2)' }}>{nextPrompt.name}</strong>?
                </div>
              </div>
              <button type="button" className="btn-close" onClick={() => setNextPrompt(null)}>×</button>
            </div>
            <div className="modal-footer" style={{ justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn-ghost" onClick={() => setNextPrompt(null)}>
                Agora não
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => openNextFromPrompt(nextPrompt)}
              >
                Agendar próximo
              </button>
            </div>
          </div>
        </div>
      )}

      <LostReasonModal
        open={!!lostMove}
        dealName={lostMove?.dealName ?? ''}
        onCancel={() => setLostMove(null)}
        onConfirm={confirmLostMove}
      />

      <MobileMoveStageSheet
        open={!!moveOpp}
        opportunity={moveOpp}
        stages={stages}
        currentStageId={
          moveOpp ? resolveStageId(moveOpp.stage, funnel.stageConfig) : mobileStageId
        }
        onClose={() => setMoveOpp(null)}
        onSelect={confirmMobileMove}
      />

      <OpportunityModal
        open={modalOpen}
        stageConfig={funnel.stageConfig}
        stageOptions={allStages.map((s) => ({ id: s.id, label: s.label }))}
        initialStage={modalStage}
        opportunity={editing}
        members={members}
        currentUserId={currentUserId}
        userRole={userRole}
        onClose={() => setModalOpen(false)}
        onSave={async (data) => {
          if (editing) {
            await updateOpportunity(editing.id, funnel.stageConfig, data);
          } else {
            await createOpportunity(funnel.id, funnel.stageConfig, data);
          }
          router.refresh();
        }}
        onDelete={
          editing
            ? async () => {
                await deleteOpportunity(editing.id);
                router.refresh();
              }
            : undefined
        }
      />
    </div>
  );
}
