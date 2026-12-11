'use client';

import { useState } from 'react';
import Link from 'next/link';
import { confirmCeoAction } from '@/app/ceo/actions';
import {
  buildEmailComposeHref,
  buildWhatsAppUrl,
  type ProposedCeoAction,
} from '@/lib/ceo/action-cards';
import { APPOINTMENT_TIPOS, type AppointmentTipo } from '@/components/board/types';
import { APP_TIMEZONE } from '@/lib/appointments/datetime';
import { stageLabel, type FunnelStageConfig } from '@/lib/funnel/stage-config';
import { isLostStage } from '@/lib/ceo/stage-utils';

type CardStatus = 'idle' | 'saving' | 'done' | 'dismissed' | 'error';

function toDateInputValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-CA', { timeZone: APP_TIMEZONE });
}

function toTimeInputValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '10:00';
  return d.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: APP_TIMEZONE,
  });
}

function getActionMeta(action: ProposedCeoAction): {
  domain: string;
  domainCls: 'agenda' | 'funil' | 'whatsapp' | 'email';
  title: string;
  confirmLabel: string;
} {
  switch (action.kind) {
    case 'schedule_appointment':
      return { domain: 'Agenda', domainCls: 'agenda', title: 'Agendar compromisso', confirmLabel: 'Confirmar agendamento' };
    case 'reschedule_appointment':
      return { domain: 'Agenda', domainCls: 'agenda', title: 'Remarcar compromisso', confirmLabel: 'Confirmar remarcação' };
    case 'complete_appointment':
      return { domain: 'Agenda', domainCls: 'agenda', title: 'Concluir compromisso', confirmLabel: 'Marcar como concluído' };
    case 'update_deal_value':
      return { domain: 'Funil', domainCls: 'funil', title: 'Atualizar valor do negócio', confirmLabel: 'Salvar valor' };
    case 'move_deal_stage':
      return { domain: 'Funil', domainCls: 'funil', title: 'Mover etapa no funil', confirmLabel: 'Mover etapa' };
    case 'add_deal_note':
      return { domain: 'Funil', domainCls: 'funil', title: 'Salvar pauta / nota', confirmLabel: 'Salvar no negócio' };
    case 'draft_message':
      return action.channel === 'whatsapp'
        ? { domain: 'WhatsApp', domainCls: 'whatsapp', title: 'Rascunho de WhatsApp', confirmLabel: '' }
        : { domain: 'E-mail', domainCls: 'email', title: 'Rascunho de e-mail', confirmLabel: '' };
  }
}

function SingleActionCard({
  action,
  stageConfig,
  onOpenDeal,
}: {
  action: ProposedCeoAction;
  stageConfig: FunnelStageConfig[];
  onOpenDeal?: (id: string) => void;
}) {
  const [status, setStatus] = useState<CardStatus>('idle');
  const [feedback, setFeedback] = useState<string>('');
  const [copied, setCopied] = useState(false);

  // Schedule / Reschedule state
  const initialScheduledAt =
    action.kind === 'schedule_appointment' || action.kind === 'reschedule_appointment'
      ? action.scheduledAt
      : '';
  const [tipo, setTipo] = useState<AppointmentTipo>(
    action.kind === 'schedule_appointment' || action.kind === 'reschedule_appointment'
      ? action.tipo
      : 'followup',
  );
  const [apptTitle, setApptTitle] = useState<string>(
    action.kind === 'schedule_appointment' || action.kind === 'reschedule_appointment'
      ? action.title
      : '',
  );
  const [datePart, setDatePart] = useState<string>(
    initialScheduledAt ? toDateInputValue(initialScheduledAt) : '',
  );
  const [timePart, setTimePart] = useState<string>(
    initialScheduledAt ? toTimeInputValue(initialScheduledAt) : '10:00',
  );

  // Deal value state
  const [valueInput, setValueInput] = useState<string>(
    action.kind === 'update_deal_value' && action.value != null ? String(action.value) : '',
  );
  const [valueDeferred, setValueDeferred] = useState<boolean>(
    action.kind === 'update_deal_value' ? action.valueDeferred : false,
  );

  // Move stage state
  const [targetStage, setTargetStage] = useState<string>(
    action.kind === 'move_deal_stage' ? action.targetStage : '',
  );
  const [lostReason, setLostReason] = useState<string>(
    action.kind === 'move_deal_stage' ? action.lostReason ?? '' : '',
  );

  // Note state
  const [noteText, setNoteText] = useState<string>(
    action.kind === 'add_deal_note' ? action.note : '',
  );

  // Draft message state
  const [msgSubject, setMsgSubject] = useState<string>(
    action.kind === 'draft_message' ? action.subject ?? '' : '',
  );
  const [msgBody, setMsgBody] = useState<string>(
    action.kind === 'draft_message' ? action.body : '',
  );

  if (status === 'dismissed') return null;

  const meta = getActionMeta(action);
  const dealId =
    'opportunityId' in action && action.opportunityId ? action.opportunityId : null;
  const dealName =
    'dealName' in action && action.dealName ? action.dealName : null;

  const visibleStages = stageConfig.filter((s) => !s.hidden);
  const movingToLost =
    action.kind === 'move_deal_stage' && isLostStage(targetStage, stageConfig);

  async function handleConfirm() {
    setStatus('saving');
    setFeedback('');

    let payload: ProposedCeoAction = action;

    if (action.kind === 'schedule_appointment') {
      if (!datePart || !timePart || !apptTitle.trim()) {
        setStatus('error');
        setFeedback('Preencha título, data e hora antes de confirmar.');
        return;
      }
      payload = {
        ...action,
        tipo,
        title: apptTitle.trim(),
        scheduledAt: `${datePart}T${timePart}`,
      };
    } else if (action.kind === 'reschedule_appointment') {
      if (!datePart || !timePart) {
        setStatus('error');
        setFeedback('Informe a nova data e hora.');
        return;
      }
      payload = {
        ...action,
        tipo,
        title: apptTitle.trim() || action.title,
        scheduledAt: `${datePart}T${timePart}`,
      };
    } else if (action.kind === 'update_deal_value') {
      const normalized = Number(valueInput.replace(/[^\d.,]/g, '').replace(',', '.'));
      if (!valueDeferred && (!Number.isFinite(normalized) || normalized <= 0)) {
        setStatus('error');
        setFeedback('Informe um valor em R$ maior que zero ou marque pós-fechamento.');
        return;
      }
      payload = {
        ...action,
        value: valueDeferred ? null : Math.round(normalized * 100) / 100,
        valueDeferred,
      };
    } else if (action.kind === 'move_deal_stage') {
      if (movingToLost && !lostReason.trim()) {
        setStatus('error');
        setFeedback('Informe o motivo da perda antes de mover para Perdido.');
        return;
      }
      payload = {
        ...action,
        targetStage,
        lostReason: movingToLost ? lostReason.trim() : null,
      };
    } else if (action.kind === 'add_deal_note') {
      if (!noteText.trim()) {
        setStatus('error');
        setFeedback('Escreva o conteúdo da nota antes de salvar.');
        return;
      }
      payload = { ...action, note: noteText.trim() };
    }

    const res = await confirmCeoAction(payload);
    if (res.ok) {
      setStatus('done');
      setFeedback(res.summary);
    } else {
      setStatus('error');
      setFeedback(res.error);
    }
  }

  async function handleCopyMessage() {
    const fullText =
      action.kind === 'draft_message' && action.channel === 'email' && msgSubject.trim()
        ? `Assunto: ${msgSubject.trim()}\n\n${msgBody}`
        : msgBody;
    try {
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setFeedback('Não foi possível copiar automaticamente.');
    }
  }

  const whatsAppUrl =
    action.kind === 'draft_message' && action.channel === 'whatsapp'
      ? buildWhatsAppUrl(action.recipientPhone, msgBody)
      : null;

  const emailComposeHref =
    action.kind === 'draft_message' && action.channel === 'email'
      ? buildEmailComposeHref({
          to: action.recipientEmail,
          subject: msgSubject,
          body: msgBody,
          opportunityId: action.opportunityId,
        })
      : null;

  return (
    <div className={`ceo-act-card ceo-act-card--${status}`}>
      <div className="ceo-act-card-head">
        <span className={`ceo-act-domain ceo-act-domain--${meta.domainCls}`}>
          {meta.domain}
        </span>
        <span className="ceo-act-title">{meta.title}</span>
        {dealName && <span className="ceo-act-deal">{dealName}</span>}
      </div>

      {action.reason && <div className="ceo-act-reason">{action.reason}</div>}

      {/* Schedule / Reschedule */}
      {(action.kind === 'schedule_appointment' || action.kind === 'reschedule_appointment') &&
        status !== 'done' && (
          <div className="ceo-act-fields">
            <div className="ceo-act-row">
              <select
                className="ceo-act-input ceo-act-input--tipo"
                value={tipo}
                onChange={(e) => setTipo(e.target.value as AppointmentTipo)}
                disabled={status === 'saving'}
                aria-label="Tipo de compromisso"
              >
                {APPOINTMENT_TIPOS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                className="ceo-act-input ceo-act-input--title"
                value={apptTitle}
                onChange={(e) => setApptTitle(e.target.value)}
                disabled={status === 'saving'}
                placeholder="Título do compromisso"
              />
            </div>
            <div className="ceo-act-row">
              <input
                type="date"
                className="ceo-act-input"
                value={datePart}
                onChange={(e) => setDatePart(e.target.value)}
                disabled={status === 'saving'}
                aria-label="Data"
              />
              <input
                type="time"
                className="ceo-act-input"
                value={timePart}
                onChange={(e) => setTimePart(e.target.value)}
                disabled={status === 'saving'}
                aria-label="Hora"
              />
            </div>
          </div>
        )}

      {/* Complete appointment */}
      {action.kind === 'complete_appointment' && status !== 'done' && (
        <div className="ceo-act-summary">
          <strong>{action.title}</strong>
        </div>
      )}

      {/* Update deal value */}
      {action.kind === 'update_deal_value' && status !== 'done' && (
        <div className="ceo-act-fields">
          <div className="ceo-act-row">
            <input
              type="text"
              inputMode="decimal"
              className="ceo-act-input ceo-act-input--money"
              value={valueInput}
              onChange={(e) => setValueInput(e.target.value)}
              disabled={status === 'saving' || valueDeferred}
              placeholder="Valor em R$ (ex: 15000)"
              aria-label="Valor em reais"
            />
            <label className="ceo-act-checkbox">
              <input
                type="checkbox"
                checked={valueDeferred}
                onChange={(e) => setValueDeferred(e.target.checked)}
                disabled={status === 'saving'}
              />
              <span>Valor só após fechamento</span>
            </label>
          </div>
        </div>
      )}

      {/* Move deal stage */}
      {action.kind === 'move_deal_stage' && status !== 'done' && (
        <div className="ceo-act-fields">
          <div className="ceo-act-row">
            <span className="ceo-act-stage-from">
              {stageLabel(stageConfig, action.currentStage)}
            </span>
            <span className="ceo-act-arrow" aria-hidden="true">→</span>
            <select
              className="ceo-act-input ceo-act-input--stage"
              value={targetStage}
              onChange={(e) => setTargetStage(e.target.value)}
              disabled={status === 'saving'}
              aria-label="Nova etapa"
            >
              {visibleStages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          {movingToLost && (
            <input
              type="text"
              className="ceo-act-input"
              value={lostReason}
              onChange={(e) => setLostReason(e.target.value)}
              disabled={status === 'saving'}
              placeholder="Motivo da perda (obrigatório)"
              aria-label="Motivo da perda"
            />
          )}
        </div>
      )}

      {/* Add deal note */}
      {action.kind === 'add_deal_note' && status !== 'done' && (
        <div className="ceo-act-fields">
          <textarea
            className="ceo-act-textarea"
            rows={3}
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            disabled={status === 'saving'}
            placeholder="Nota ou pauta da reunião..."
          />
        </div>
      )}

      {/* Draft message (WhatsApp or E-mail) */}
      {action.kind === 'draft_message' && (
        <div className="ceo-act-fields">
          {(action.recipientName || action.recipientEmail || action.recipientPhone) && (
            <div className="ceo-act-recipient">
              Para:{' '}
              <strong>
                {action.recipientName ||
                  action.recipientEmail ||
                  action.recipientPhone}
              </strong>
              {action.channel === 'email' && action.recipientEmail && (
                <span> ({action.recipientEmail})</span>
              )}
              {action.channel === 'whatsapp' && action.recipientPhone && (
                <span> ({action.recipientPhone})</span>
              )}
            </div>
          )}
          {action.channel === 'email' && (
            <input
              type="text"
              className="ceo-act-input"
              value={msgSubject}
              onChange={(e) => setMsgSubject(e.target.value)}
              placeholder="Assunto do e-mail"
              aria-label="Assunto do e-mail"
            />
          )}
          <textarea
            className="ceo-act-textarea"
            rows={4}
            value={msgBody}
            onChange={(e) => setMsgBody(e.target.value)}
            aria-label="Texto da mensagem"
          />
        </div>
      )}

      {feedback && (
        <div className={`ceo-act-feedback ceo-act-feedback--${status}`}>
          {status === 'done' ? '✓ ' : ''}
          {feedback}
        </div>
      )}

      <div className="ceo-act-actions">
        {action.kind === 'draft_message' ? (
          <>
            {action.channel === 'whatsapp' && whatsAppUrl && (
              <a
                href={whatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ceo-act-btn ceo-act-btn--whatsapp"
              >
                Abrir no WhatsApp
              </a>
            )}
            {action.channel === 'email' && emailComposeHref && (
              <Link href={emailComposeHref} className="ceo-act-btn ceo-act-btn--confirm" prefetch={false}>
                Abrir em E-mails
              </Link>
            )}
            <button
              type="button"
              className="ceo-act-btn ceo-act-btn--secondary"
              onClick={handleCopyMessage}
            >
              {copied ? 'Copiado!' : 'Copiar texto'}
            </button>
            <button
              type="button"
              className="ceo-act-btn ceo-act-btn--dismiss"
              onClick={() => setStatus('dismissed')}
            >
              Dispensar
            </button>
          </>
        ) : status !== 'done' ? (
          <>
            <button
              type="button"
              className="ceo-act-btn ceo-act-btn--confirm"
              onClick={handleConfirm}
              disabled={status === 'saving'}
            >
              {status === 'saving' ? 'Aplicando…' : meta.confirmLabel}
            </button>
            <button
              type="button"
              className="ceo-act-btn ceo-act-btn--dismiss"
              onClick={() => setStatus('dismissed')}
              disabled={status === 'saving'}
            >
              Ignorar
            </button>
          </>
        ) : null}

        {dealId && onOpenDeal && (
          <button
            type="button"
            className="ceo-act-btn ceo-act-btn--link"
            onClick={() => onOpenDeal(dealId)}
          >
            Abrir negócio →
          </button>
        )}
      </div>
    </div>
  );
}

export function CeoActionCards({
  actions,
  stageConfig,
  onOpenDeal,
  heading = 'Ações sugeridas pela IA — revise antes de aplicar',
}: {
  actions: ProposedCeoAction[];
  stageConfig: FunnelStageConfig[];
  onOpenDeal?: (id: string) => void;
  heading?: string;
}) {
  if (!actions || actions.length === 0) return null;

  return (
    <div className="ceo-act-wrap">
      <div className="ceo-act-wrap-header">
        {heading}
      </div>
      <div className="ceo-act-list">
        {actions.map((action, idx) => {
          const targetId =
            'appointmentId' in action
              ? action.appointmentId
              : 'opportunityId' in action
                ? action.opportunityId
                : '';
          return (
            <SingleActionCard
              key={`${action.kind}-${targetId}-${idx}`}
              action={action}
              stageConfig={stageConfig}
              onOpenDeal={onOpenDeal}
            />
          );
        })}
      </div>
    </div>
  );
}
