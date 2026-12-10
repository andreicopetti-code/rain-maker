'use client';

import { useState, useTransition } from 'react';
import { confirmCeoAgendaAction } from '@/app/ceo/actions';
import {
  ceoActionKindHint,
  ceoActionLabel,
  formatTipoLabel,
  type ProposedCeoAction,
} from '@/lib/ceo/action-cards';
import {
  scheduledAtToDate,
  scheduledAtToTime,
  buildScheduledAt,
  formatApptCompact,
} from '@/lib/appointments/datetime';
import { APPOINTMENT_TIPOS, type AppointmentTipo } from '@/components/board/types';

type CardState = 'idle' | 'done' | 'error' | 'dismissed';

function toLocalInputs(iso: string): { date: string; time: string } {
  try {
    return { date: scheduledAtToDate(iso), time: scheduledAtToTime(iso) };
  } catch {
    const fallback = new Date();
    const date = fallback.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
    return { date, time: '10:00' };
  }
}

function ActionCard({
  action,
  onOpenDeal,
}: {
  action: ProposedCeoAction;
  onOpenDeal?: (id: string) => void;
}) {
  const [state, setState] = useState<CardState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const initialIso =
    action.kind === 'complete'
      ? null
      : action.scheduledAt;
  const initial = initialIso ? toLocalInputs(initialIso) : toLocalInputs(new Date().toISOString());
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [tipo, setTipo] = useState<AppointmentTipo>(
    action.kind === 'schedule'
      ? action.tipo
      : action.kind === 'reschedule' && action.tipo
        ? action.tipo
        : 'ligacao',
  );
  const [title, setTitle] = useState(
    action.kind === 'schedule'
      ? action.title
      : action.title ?? 'Compromisso',
  );

  const dealName = action.dealName?.trim() || null;
  const opportunityId =
    action.kind === 'schedule'
      ? action.opportunityId
      : action.opportunityId ?? null;

  function apply() {
    if (state === 'done' || isPending) return;
    setError(null);

    startTransition(async () => {
      let payload: ProposedCeoAction = action;

      if (action.kind === 'schedule') {
        payload = {
          ...action,
          tipo,
          title: title.trim() || action.title,
          scheduledAt: buildScheduledAt(date, time),
        };
      } else if (action.kind === 'reschedule') {
        payload = {
          ...action,
          tipo,
          title: title.trim() || action.title,
          scheduledAt: buildScheduledAt(date, time),
        };
      }

      const result = await confirmCeoAgendaAction(payload);
      if (!result.ok) {
        setState('error');
        setError(result.error);
        return;
      }
      setState('done');
    });
  }

  if (state === 'dismissed') return null;

  const kindClass =
    action.kind === 'schedule'
      ? 'schedule'
      : action.kind === 'reschedule'
        ? 'reschedule'
        : 'complete';

  return (
    <div className={`ceo-action-card ceo-action-card--${kindClass}${state === 'done' ? ' ceo-action-card--done' : ''}`}>
      <div className="ceo-action-card-head">
        <span className="ceo-action-card-kind">{ceoActionLabel(action.kind)}</span>
        <span className="ceo-action-card-hint">{ceoActionKindHint(action.kind)}</span>
      </div>

      <div className="ceo-action-card-title">
        {dealName ? <strong>{dealName}</strong> : <strong>{title || 'Compromisso'}</strong>}
        {dealName && title ? <span className="ceo-action-card-sub"> · {title}</span> : null}
      </div>

      {action.kind === 'complete' ? (
        <p className="ceo-action-card-meta">
          Confirma concluir este compromisso
          {action.title ? ` (“${action.title}”)` : ''}?
        </p>
      ) : (
        <div className="ceo-action-card-fields">
          <label className="ceo-action-field">
            <span>Tipo</span>
            <select
              value={tipo}
              onChange={(e) => setTipo(e.target.value as AppointmentTipo)}
              disabled={isPending || state === 'done'}
            >
              {APPOINTMENT_TIPOS.map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
          </label>
          <label className="ceo-action-field ceo-action-field--grow">
            <span>Título</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={isPending || state === 'done'}
            />
          </label>
          <label className="ceo-action-field">
            <span>Data</span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              disabled={isPending || state === 'done'}
            />
          </label>
          <label className="ceo-action-field">
            <span>Hora</span>
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              disabled={isPending || state === 'done'}
            />
          </label>
        </div>
      )}

      {action.kind !== 'complete' && (
        <p className="ceo-action-card-preview">
          {formatTipoLabel(tipo)} · {formatApptCompact(buildScheduledAt(date, time))}
        </p>
      )}

      {error && <p className="ceo-action-card-error">{error}</p>}

      <div className="ceo-action-card-actions">
        {state === 'done' ? (
          <span className="ceo-action-card-ok">Aplicado na agenda</span>
        ) : (
          <>
            <button
              type="button"
              className="ceo-action-confirm"
              onClick={apply}
              disabled={isPending}
            >
              {isPending ? 'Aplicando…' : `Confirmar · ${ceoActionLabel(action.kind)}`}
            </button>
            <button
              type="button"
              className="ceo-action-dismiss"
              onClick={() => setState('dismissed')}
              disabled={isPending}
            >
              Ignorar
            </button>
          </>
        )}
        {opportunityId && onOpenDeal && (
          <button
            type="button"
            className="ceo-action-open-deal"
            onClick={() => onOpenDeal(opportunityId)}
          >
            Abrir negócio
          </button>
        )}
      </div>
    </div>
  );
}

export function CeoActionCards({
  actions,
  onOpenDeal,
}: {
  actions: ProposedCeoAction[];
  onOpenDeal?: (id: string) => void;
}) {
  if (!actions.length) return null;

  return (
    <div className="ceo-action-cards" aria-label="Ações sugeridas pela IA">
      <div className="ceo-action-cards-label">Ações sugeridas — confirme para aplicar</div>
      {actions.map((action, i) => (
        <ActionCard
          key={`${action.kind}-${action.kind === 'schedule' ? action.opportunityId : action.appointmentId}-${i}`}
          action={action}
          onOpenDeal={onOpenDeal}
        />
      ))}
    </div>
  );
}
