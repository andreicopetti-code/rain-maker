'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { getCopilotData, saveCopilotOutcome } from '@/app/ceo/copilot-actions';
import type { CopilotPageData } from '@/app/ceo/copilot-data';
import { APP_TIMEZONE } from '@/lib/appointments/datetime';
import {
  COPILOT_DAILY_LIMIT, OUTCOME_LABELS, copilotGuidance,
  type CopilotOutcome, type CopilotTask, type RecordCopilotInput,
} from '@/lib/ceo/copilot';
import type { ProposedCeoAction } from '@/lib/ceo/action-cards';
import { CeoActionCards } from './CeoActionCards';
import './copilot.css';

const dates = new Intl.DateTimeFormat('pt-BR', { timeZone: APP_TIMEZONE, dateStyle: 'short' });
const appointments = new Intl.DateTimeFormat('pt-BR', { timeZone: APP_TIMEZONE, dateStyle: 'short', timeStyle: 'short' });

function showDate(day: string) {
  return dates.format(new Date(`${day}T12:00:00Z`));
}

function dealHref(id: string) {
  return `/funil?deal=${encodeURIComponent(id)}`;
}

function nextDrafts(task: CopilotTask): ProposedCeoAction[] {
  const { deal } = task;
  const guidance = copilotGuidance(task);
  const draft = {
    kind: 'draft_message' as const, opportunityId: deal.id, dealName: deal.title, body: guidance.message,
  };
  const drafts: ProposedCeoAction[] = [];
  if (deal.contactPhone) drafts.push({ ...draft, channel: 'whatsapp', recipientPhone: deal.contactPhone });
  if (deal.contactEmail) drafts.push({ ...draft, channel: 'email', recipientEmail: deal.contactEmail, subject: guidance.subject });
  if (!drafts.length) drafts.push({ ...draft, channel: 'whatsapp' });
  return drafts;
}

function OutcomeForm({ day, dealId, onSaved }: {
  day: string;
  dealId: string;
  onSaved: (duplicate: boolean) => void;
}) {
  const [outcome, setOutcome] = useState<CopilotOutcome | ''>('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!outcome || busy.current) return;
    const form = new FormData(event.currentTarget);
    const input: RecordCopilotInput = {
      day, dealId, outcome,
      nextStep: String(form.get('nextStep') ?? ''),
      nextStepDate: String(form.get('nextStepDate') ?? ''),
      reason: String(form.get('reason') ?? ''),
    };
    busy.current = true;
    setPending(true);
    setError('');
    try {
      const result = await saveCopilotOutcome(input);
      if (result.ok) onSaved(result.alreadyRecorded);
      else setError(result.error);
    } catch {
      setError('Não foi possível registrar o resultado. Tente novamente.');
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <form className="ceo-pilot-form" onSubmit={submit}>
      <label>
        Resultado da ação
        <select value={outcome} onChange={(event) => {
          setOutcome(event.target.value as CopilotOutcome | '');
          setError('');
        }} disabled={pending} required>
          <option value="">Selecione</option>
          {Object.entries(OUTCOME_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      {outcome === 'confirmed' && (
        <div className="ceo-pilot-form-fields">
          <label>
            O que o comprador aceitou?
            <input name="nextStep" required maxLength={240} placeholder="Ex.: Diretoria vai revisar a proposta" disabled={pending} />
          </label>
          <label>
            Data combinada
            <input name="nextStepDate" type="date" min={day} required disabled={pending} />
          </label>
        </div>
      )}
      {outcome === 'not_relevant' && (
        <label>
          Por que a sugestão não se aplica?
          <input name="reason" required maxLength={240} placeholder="Ex.: A decisão já foi informada" disabled={pending} />
        </label>
      )}
      <button type="submit" className="ceo-pilot-primary" disabled={pending || !outcome}>{pending ? 'Registrando…' : 'Registrar resultado'}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

function TaskCard({ task, position, day, canRecord, onSaved }: {
  task: CopilotTask;
  position: number;
  day: string;
  canRecord: boolean;
  onSaved: (duplicate: boolean) => void;
}) {
  const { deal, appointment, nextAppointment } = task;
  const guidance = copilotGuidance(task);
  const [draftOpen, setDraftOpen] = useState(false);
  return (
    <article className="ceo-pilot-card">
      <div className="ceo-pilot-kicker">{position}. {guidance.label}</div>
      <h3><Link href={dealHref(deal.id)} prefetch={false}>{deal.title}</Link></h3>
      <p className="ceo-pilot-evidence">
        <strong>Evidência:</strong>{' '}
        {appointment
          ? `Follow-up de ${appointments.format(new Date(appointment.scheduled_at))} segue pendente na agenda.`
          : `Negócio na etapa ${task.stage}, sem previsão de fechamento cadastrada.`}
        {nextAppointment && ` Há um compromisso em ${appointments.format(new Date(nextAppointment.scheduled_at))}.`}
      </p>
      <p><strong>Próximo passo:</strong> {guidance.nextMove}</p>
      <p className="ceo-pilot-evidence"><strong>Responsável:</strong> Você · <strong>Prazo sugerido:</strong>{' '}
        {task.suggestedDate === day ? 'Hoje' : showDate(task.suggestedDate)}
      </p>
      <div className="ceo-pilot-actions">
        {canRecord && <button type="button" aria-expanded={draftOpen} onClick={() => setDraftOpen(!draftOpen)}>
          {draftOpen ? 'Ocultar rascunho' : 'Preparar mensagem'}
        </button>}
        <Link href={dealHref(deal.id)} prefetch={false}>Abrir negócio</Link>
      </div>
      {draftOpen && <CeoActionCards actions={nextDrafts(task)} stageConfig={[]} heading="Rascunho — revise antes de abrir o canal" />}
      {canRecord && <OutcomeForm day={day} dealId={deal.id} onSaved={onSaved} />}
    </article>
  );
}

function TeamOverview({ team }: { team: NonNullable<CopilotPageData['team']> }) {
  return (
    <section className="ceo-pilot-section" aria-label="Visão do gestor">
      <h2>Visão do gestor</h2>
      <p>Últimos 7 dias, na carteira atual da equipe.</p>
      <p><strong>{team.summary.confirmed} de {team.summary.treated}</strong> negócios trabalhados tiveram um próximo passo aceito com data.{' '}
        <strong>{team.summary.notRelevant}</strong> sugestões não se aplicavam.</p>
      <p className="ceo-pilot-evidence">Conta negócios com resultado comercial registrado, uma vez por negócio. Sugestões não aplicáveis ficam fora da taxa.</p>
      {team.sellers.length === 0 ? <p>Ainda não há pendências ou resultados registrados.</p> : (
        <ul className="ceo-pilot-list">
          {team.sellers.map((seller) => (
            <li key={seller.id}>
              <strong>{seller.name}</strong> — {seller.pending} {seller.pending === 1 ? 'sinal pendente' : 'sinais pendentes'} ·{' '}
              {seller.summary.confirmed} de {seller.summary.treated} com próximo passo aceito
              {seller.priority && <div>
                Prioridade para revisar: <Link href={dealHref(seller.priority.dealId)} prefetch={false}>{seller.priority.title}</Link>{' '}
                ({seller.priority.signal === 'overdue_followup' ? 'follow-up vencido' : 'sem data no CRM'})
              </div>}
            </li>
          ))}
        </ul>
      )}
      {team.feedback.length > 0 && <>
        <h3>Sugestões que não se aplicavam</h3>
        <ul className="ceo-pilot-list">
          {team.feedback.map((row) => <li key={`${row.day}/${row.dealId}`}>
            {showDate(row.day)} · <Link href={dealHref(row.dealId)} prefetch={false}>{row.title}</Link> — {row.reason}
          </li>)}
        </ul>
      </>}
    </section>
  );
}

export function CeoCopilot({ active }: { active: boolean }) {
  const [data, setData] = useState<CopilotPageData | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const request = useRef(0);

  const load = useCallback(async () => {
    const id = ++request.current;
    setLoading(true);
    setError('');
    try {
      const result = await getCopilotData();
      if (id !== request.current) return;
      if ('error' in result) setError(result.error);
      else setData(result.data);
    } catch {
      if (id === request.current) setError('Não foi possível carregar a fila comercial. Tente novamente.');
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (active) void load();
    return () => { request.current += 1; };
  }, [active, load]);

  function onSaved(duplicate: boolean) {
    setNotice(duplicate ? 'Já havia um resultado registrado hoje para este negócio.' : 'Resultado registrado.');
    void load();
  }

  return (
    <div className="ceo-pilot" hidden={!active}>
      <header className="ceo-pilot-hero">
        <div className="ceo-pilot-kicker">Copiloto comercial · Piloto</div>
        <h1>Hoje na sua carteira</h1>
        <p>Até três ações para destravar negociações. Registre o retorno para acompanhar o avanço.</p>
        <button type="button" onClick={() => void load()} disabled={loading}>{loading ? 'Atualizando…' : 'Atualizar fila'}</button>
      </header>
      <div className="ceo-pilot-status" role="status">{notice || (loading && !data ? 'Carregando fila comercial…' : '')}</div>
      {error && <p className="ceo-pilot-section" role="alert">{error}</p>}
      {data && (
        <>
          <section aria-label="Ações prioritárias" className="ceo-pilot-section">
            <h2>Suas prioridades</h2>
            {data.tasks.length ? <div className="ceo-pilot-grid">
              {data.tasks.map((task, index) => <TaskCard key={`${data.day}/${task.deal.id}`} task={task}
                position={data.todayCount + index + 1} day={data.day} canRecord={data.canRecord && !error} onSaved={onSaved} />)}
            </div> : <p>{data.todayCount >= COPILOT_DAILY_LIMIT
              ? 'Você registrou as três prioridades de hoje.'
              : 'Nenhuma nova prioridade encontrada nos sinais deste piloto.'}</p>}
          </section>
          {data.history.length > 0 && <section className="ceo-pilot-section" aria-label="Seus registros recentes">
            <h2>Seus registros recentes</h2>
            <ul className="ceo-pilot-list">
              {data.history.map((record) => <li key={`${record.day}/${record.dealId}`}>
                <strong>{showDate(record.day)} · {record.title}</strong> — {OUTCOME_LABELS[record.outcome]}
                {record.nextStepDate && <div>{record.nextStep} · {showDate(record.nextStepDate)}</div>}
                {record.reason && <div>{record.reason}</div>}
              </li>)}
            </ul>
          </section>}
          {data.team && <TeamOverview team={data.team} />}
        </>
      )}
    </div>
  );
}
