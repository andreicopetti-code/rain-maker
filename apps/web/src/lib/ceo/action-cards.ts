import type { AppointmentTipo } from '@/components/board/types';
import { APPOINTMENT_TIPOS } from '@/components/board/types';
import {
  buildScheduledAt,
  normalizeScheduledAt,
  suggestNextApptDateKey,
  todayInAppTz,
} from '@/lib/appointments/datetime';

/** Minimal shapes — avoid importing context.ts (circular with prompts). */
type AgendaLike = {
  id: string;
  titulo: string;
  tipo: string;
  scheduledAt: string;
  dealNome: string | null;
  opportunityId: string | null;
};

type OppLike = {
  id: string;
  title: string;
  updated_at: string | null;
  next_appointment?: string | null;
  next_appt_tipo?: string | null;
  contact_name?: string | null;
  contact_company?: string | null;
};

export const CEO_ACTION_KINDS = ['schedule', 'reschedule', 'complete'] as const;
export type CeoActionKind = (typeof CEO_ACTION_KINDS)[number];

const TIPO_SET = new Set<string>(APPOINTMENT_TIPOS.map((t) => t.id));

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ACTIONS_FENCE_RE =
  /```(?:rm-actions|json)?\s*\n([\s\S]*?)```/i;

const ACTIONS_HTML_RE =
  /<!--\s*rm-actions\s*([\s\S]*?)-->/i;

export type ProposedScheduleAction = {
  kind: 'schedule';
  opportunityId: string;
  tipo: AppointmentTipo;
  title: string;
  scheduledAt: string;
  dealName?: string | null;
  note?: string | null;
};

export type ProposedRescheduleAction = {
  kind: 'reschedule';
  appointmentId: string;
  scheduledAt: string;
  tipo?: AppointmentTipo;
  title?: string;
  dealName?: string | null;
  opportunityId?: string | null;
  note?: string | null;
};

export type ProposedCompleteAction = {
  kind: 'complete';
  appointmentId: string;
  title?: string;
  dealName?: string | null;
  opportunityId?: string | null;
};

export type ProposedCeoAction =
  | ProposedScheduleAction
  | ProposedRescheduleAction
  | ProposedCompleteAction;

export type ParseCeoActionsResult = {
  content: string;
  actions: ProposedCeoAction[];
};

export type CeoActionGrounding = {
  dealIds: Set<string>;
  appointmentIds: Set<string>;
};

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value.trim());
}

function asTipo(value: unknown): AppointmentTipo | null {
  if (typeof value !== 'string') return null;
  const t = value.trim().toLowerCase();
  if (!TIPO_SET.has(t)) return null;
  return t as AppointmentTipo;
}

function asNonEmpty(value: unknown, max = 160): string | null {
  if (typeof value !== 'string') return null;
  const t = value.trim().replace(/\s+/g, ' ');
  if (!t) return null;
  return t.slice(0, max);
}

function asIsoDateTime(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw) return null;
  // Accept date-only → default 10:00 Brasília
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return normalizeScheduledAt(`${raw}T10:00:00-03:00`);
  }
  const normalized = normalizeScheduledAt(raw);
  const ms = Date.parse(normalized);
  if (Number.isNaN(ms)) return null;
  return normalized;
}

function extractActionsBlob(raw: string): { body: string; blob: string | null } {
  const fence = raw.match(ACTIONS_FENCE_RE);
  if (fence) {
    return {
      body: raw.replace(fence[0], '').trim(),
      blob: fence[1].trim(),
    };
  }
  const html = raw.match(ACTIONS_HTML_RE);
  if (html) {
    return {
      body: raw.replace(html[0], '').trim(),
      blob: html[1].trim(),
    };
  }
  return { body: raw.trim(), blob: null };
}

function coerceActionList(parsed: unknown): unknown[] {
  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { actions?: unknown }).actions)) {
    return (parsed as { actions: unknown[] }).actions;
  }
  return [];
}

function normalizeRawAction(raw: Record<string, unknown>): ProposedCeoAction | null {
  const kindRaw = String(raw.kind ?? raw.type ?? raw.acao ?? '').trim().toLowerCase();
  const kind =
    kindRaw === 'schedule' || kindRaw === 'agendar'
      ? 'schedule'
      : kindRaw === 'reschedule' || kindRaw === 'remarcar'
        ? 'reschedule'
        : kindRaw === 'complete' || kindRaw === 'done' || kindRaw === 'marcar_feito' || kindRaw === 'feito'
          ? 'complete'
          : null;
  if (!kind) return null;

  const dealName = asNonEmpty(raw.dealName ?? raw.deal_name ?? raw.empresa ?? raw.company, 120);
  const note = asNonEmpty(raw.note ?? raw.nota, 500);

  if (kind === 'schedule') {
    const opportunityId = raw.opportunityId ?? raw.opportunity_id ?? raw.dealId ?? raw.deal_id;
    const scheduledAt = asIsoDateTime(raw.scheduledAt ?? raw.scheduled_at ?? raw.quando ?? raw.when);
    const tipo = asTipo(raw.tipo ?? raw.type_appt ?? raw.appointment_tipo) ?? 'ligacao';
    const title = asNonEmpty(raw.title ?? raw.titulo, 120);
    if (!isUuid(opportunityId) || !scheduledAt || !title) return null;
    return {
      kind: 'schedule',
      opportunityId: opportunityId.trim(),
      tipo,
      title,
      scheduledAt,
      dealName,
      note,
    };
  }

  if (kind === 'reschedule') {
    const appointmentId = raw.appointmentId ?? raw.appointment_id ?? raw.apptId ?? raw.appt_id;
    const scheduledAt = asIsoDateTime(raw.scheduledAt ?? raw.scheduled_at ?? raw.quando ?? raw.when);
    const tipo = asTipo(raw.tipo ?? raw.type_appt ?? raw.appointment_tipo) ?? undefined;
    const title = asNonEmpty(raw.title ?? raw.titulo, 120) ?? undefined;
    const opportunityIdRaw = raw.opportunityId ?? raw.opportunity_id ?? raw.dealId ?? raw.deal_id;
    if (!isUuid(appointmentId) || !scheduledAt) return null;
    return {
      kind: 'reschedule',
      appointmentId: String(appointmentId).trim(),
      scheduledAt,
      tipo,
      title,
      dealName,
      opportunityId: isUuid(opportunityIdRaw) ? String(opportunityIdRaw).trim() : null,
      note,
    };
  }

  const appointmentId = raw.appointmentId ?? raw.appointment_id ?? raw.apptId ?? raw.appt_id;
  const title = asNonEmpty(raw.title ?? raw.titulo, 120) ?? undefined;
  const opportunityIdRaw = raw.opportunityId ?? raw.opportunity_id ?? raw.dealId ?? raw.deal_id;
  if (!isUuid(appointmentId)) return null;
  return {
    kind: 'complete',
    appointmentId: String(appointmentId).trim(),
    title,
    dealName,
    opportunityId: isUuid(opportunityIdRaw) ? String(opportunityIdRaw).trim() : null,
  };
}

export function groundCeoActions(
  actions: ProposedCeoAction[],
  grounding: CeoActionGrounding,
): ProposedCeoAction[] {
  const out: ProposedCeoAction[] = [];
  const seen = new Set<string>();

  for (const action of actions) {
    if (action.kind === 'schedule') {
      if (!grounding.dealIds.has(action.opportunityId.toLowerCase())) continue;
      const key = `schedule:${action.opportunityId}:${action.scheduledAt}:${action.tipo}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(action);
      continue;
    }

    if (!grounding.appointmentIds.has(action.appointmentId.toLowerCase())) continue;
    const groundedAppt =
      action.opportunityId && !grounding.dealIds.has(action.opportunityId.toLowerCase())
        ? { ...action, opportunityId: null }
        : action;
    const key =
      groundedAppt.kind === 'complete'
        ? `complete:${groundedAppt.appointmentId}`
        : `reschedule:${groundedAppt.appointmentId}:${groundedAppt.scheduledAt}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(groundedAppt);
  }

  return out.slice(0, 8);
}

/** Strip + parse ```rm-actions``` / <!--rm-actions--> blocks; ground against known ids. */
export function parseCeoActions(
  rawContent: string,
  grounding: CeoActionGrounding,
): ParseCeoActionsResult {
  const { body, blob } = extractActionsBlob(rawContent);
  if (!blob) return { content: body, actions: [] };

  let parsed: unknown;
  try {
    parsed = JSON.parse(blob);
  } catch {
    // Tolerate trailing commas / single quotes lightly
    try {
      const softened = blob
        .replace(/,\s*([}\]])/g, '$1')
        .replace(/'/g, '"');
      parsed = JSON.parse(softened);
    } catch {
      return { content: body, actions: [] };
    }
  }

  const rawActions = coerceActionList(parsed)
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map(normalizeRawAction)
    .filter((a): a is ProposedCeoAction => a !== null);

  return {
    content: body,
    actions: groundCeoActions(rawActions, grounding),
  };
}

export function ceoActionLabel(kind: CeoActionKind): string {
  if (kind === 'schedule') return 'Agendar';
  if (kind === 'reschedule') return 'Remarcar';
  return 'Marcar feito';
}

export function ceoActionKindHint(kind: CeoActionKind): string {
  if (kind === 'schedule') return 'Criar compromisso no negócio';
  if (kind === 'reschedule') return 'Atualizar data/hora do compromisso';
  return 'Marcar compromisso como concluído';
}

export function formatTipoLabel(tipo: AppointmentTipo | string): string {
  const found = APPOINTMENT_TIPOS.find((t) => t.id === tipo);
  return found?.label ?? tipo;
}

/** Prompt block: teach the model to emit confirmable agenda actions. */
export function buildActionCardsPromptSection(): string {
  return `
═══════════════════════════════
AÇÕES CONFIRMÁVEIS (AGENDA)
═══════════════════════════════
Se propor agendar/remarcar/concluir, termine com bloco (UI oculta e mostra botões):

\`\`\`rm-actions
{"actions":[{"kind":"schedule","opportunityId":"<uuid>","tipo":"ligacao","title":"Ligar","scheduledAt":"2026-12-11T10:00:00-03:00","dealName":"Empresa"},{"kind":"complete","appointmentId":"<uuid>","title":"Reunião","dealName":"Empresa"},{"kind":"reschedule","appointmentId":"<uuid>","scheduledAt":"2026-12-12T15:00:00-03:00","title":"Retorno","dealName":"Empresa"}]}
\`\`\`

• kind: schedule | reschedule | complete — só ids do contexto (nunca invente)
• scheduledAt ISO -03:00 (só dia → 10:00); máx. 5 ações
• Sempre escreva o texto da resposta ANTES do bloco; nunca responda só com o JSON
• Sem ação de agenda → não emita o bloco`;
}

function dealDisplayName(o: OppLike): string {
  return (o.contact_company || o.contact_name || o.title || 'Negócio').trim();
}

function hasFutureAppt(o: OppLike): boolean {
  return !!o.next_appointment && new Date(o.next_appointment) > new Date();
}

function daysAgo(dateStr: string | null): number {
  if (!dateStr) return 0;
  const d = new Date(dateStr);
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  d.setHours(0, 0, 0, 0);
  return Math.max(0, Math.floor((now.getTime() - d.getTime()) / 86400000));
}

/**
 * Propostas determinísticas a partir da agenda/funil — garante cards úteis
 * mesmo quando o LLM só devolve títulos ou omite rm-actions.
 */
export function buildDeterministicAgendaActions(
  overdueEvents: AgendaLike[],
  opps: OppLike[],
  preferredDealIds: string[] = [],
): ProposedCeoAction[] {
  const actions: ProposedCeoAction[] = [];
  const seenAppt = new Set<string>();
  const seenDeal = new Set<string>();

  for (const ev of overdueEvents.slice(0, 3)) {
    if (!ev.id || seenAppt.has(ev.id)) continue;
    seenAppt.add(ev.id);
    actions.push({
      kind: 'complete',
      appointmentId: ev.id,
      title: ev.titulo,
      dealName: ev.dealNome,
      opportunityId: ev.opportunityId,
    });
  }

  const preferred = new Set(preferredDealIds.map((id) => id.toLowerCase()));
  const candidates = [...opps]
    .filter((o) => !hasFutureAppt(o))
    .sort((a, b) => {
      const ap = preferred.has(a.id.toLowerCase()) ? 0 : 1;
      const bp = preferred.has(b.id.toLowerCase()) ? 0 : 1;
      if (ap !== bp) return ap - bp;
      return daysAgo(b.updated_at) - daysAgo(a.updated_at);
    });

  const when = buildScheduledAt(suggestNextApptDateKey(todayInAppTz()), '10:00');
  for (const o of candidates) {
    if (actions.length >= 5) break;
    if (seenDeal.has(o.id)) continue;
    // Skip if we already proposed complete for this deal's overdue appt only — still schedule next
    seenDeal.add(o.id);
    const tipo = (o.next_appt_tipo as AppointmentTipo | null) || 'ligacao';
    const safeTipo = TIPO_SET.has(tipo) ? tipo : 'ligacao';
    actions.push({
      kind: 'schedule',
      opportunityId: o.id,
      tipo: safeTipo as AppointmentTipo,
      title: `Retorno — ${dealDisplayName(o)}`.slice(0, 120),
      scheduledAt: when,
      dealName: dealDisplayName(o),
      note: daysAgo(o.updated_at) >= 7
        ? `Parado ${daysAgo(o.updated_at)}d — reativar`
        : 'Sem compromisso futuro',
    });
  }

  return actions.slice(0, 5);
}

/** Merge AI actions with deterministic fallbacks (AI first, then fill gaps). */
export function mergeCeoActions(
  primary: ProposedCeoAction[],
  fallback: ProposedCeoAction[],
  grounding: CeoActionGrounding,
  limit = 5,
): ProposedCeoAction[] {
  const groundedPrimary = groundCeoActions(primary, grounding);
  const groundedFallback = groundCeoActions(fallback, grounding);
  const out: ProposedCeoAction[] = [];
  const keys = new Set<string>();

  const keyOf = (a: ProposedCeoAction) =>
    a.kind === 'schedule'
      ? `schedule:${a.opportunityId}`
      : `${a.kind}:${a.appointmentId}`;

  for (const a of [...groundedPrimary, ...groundedFallback]) {
    const k = keyOf(a);
    if (keys.has(k)) continue;
    keys.add(k);
    out.push(a);
    if (out.length >= limit) break;
  }
  return out;
}

/** True when the model only echoed section headers without real deal content. */
export function isThinAgendaResponse(content: string): boolean {
  const text = content.replace(/```[\s\S]*?```/g, '').trim();
  if (!text) return true;
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length <= 3) return true;
  const hasDealMarker = /\[id:\s*[0-9a-f-]+\]/i.test(text) || /\*\*[^*]{2,}\*\*/.test(text);
  const headerOnly = lines.every((l) =>
    /^(📅|🔴|🟡|🟢|ORGANIZAR|ATRASADOS|AGENDAR|PRIORIDADE)/i.test(l) ||
    /^#{1,3}\s/.test(l),
  );
  return headerOnly || !hasDealMarker;
}

/** Build a short PT summary from actions (never show model scratchpad). */
export function buildAgendaFallbackContent(actions: ProposedCeoAction[]): string {
  if (actions.length === 0) {
    return [
      '📅 ORGANIZAR A SEMANA',
      '',
      'Não há atrasados nem negócios sem próximo compromisso na carteira carregada.',
      'Sua agenda dos próximos dias já está preenchida — use os chips Fechar agora / Em risco para priorizar receita, ou abra a Agenda para ajustar horários.',
    ].join('\n');
  }

  const lines = [
    '📅 ORGANIZAR A SEMANA',
    '',
    'Priorizei o que destrava a carteira (atrasados e negócios sem compromisso).',
    'Confirme os cards abaixo para aplicar — nada é gravado automaticamente.',
    '',
  ];
  for (const a of actions) {
    if (a.kind === 'complete') {
      lines.push(`• **${a.dealName || a.title || 'Compromisso'}** — marcar feito${a.title ? ` (${a.title})` : ''}`);
    } else if (a.kind === 'schedule') {
      lines.push(`• **${a.dealName || 'Negócio'}** [id:${a.opportunityId}] — agendar: ${a.title}`);
    } else {
      lines.push(`• **${a.dealName || a.title || 'Compromisso'}** — remarcar`);
    }
  }
  return lines.join('\n');
}
