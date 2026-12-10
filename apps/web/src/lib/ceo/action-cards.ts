import type { AppointmentTipo } from '@/components/board/types';
import { APPOINTMENT_TIPOS } from '@/components/board/types';
import { normalizeScheduledAt } from '@/lib/appointments/datetime';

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
AÇÕES CONFIRMÁVEIS (AGENDA) — OBRIGATÓRIO QUANDO PROPUSER AGENDA
═══════════════════════════════
Além do texto para o usuário, quando sugerir agendar, remarcar ou concluir um compromisso, termine a resposta com um bloco JSON (a UI oculta o bloco e mostra botões de confirmação):

\`\`\`rm-actions
{"actions":[
  {"kind":"schedule","opportunityId":"<uuid do negócio>","tipo":"ligacao","title":"Ligar para Contato","scheduledAt":"2026-12-11T10:00:00-03:00","dealName":"Empresa"},
  {"kind":"reschedule","appointmentId":"<uuid do compromisso>","scheduledAt":"2026-12-12T15:00:00-03:00","title":"Retorno","dealName":"Empresa"},
  {"kind":"complete","appointmentId":"<uuid do compromisso>","title":"Reunião","dealName":"Empresa"}
]}
\`\`\`

Regras:
• kind permitido: schedule | reschedule | complete
• Use SOMENTE opportunityId / appointmentId (appt=<uuid>) presentes no contexto — nunca invente ids
• scheduledAt em ISO com fuso de Brasília (-03:00). Se só tiver dia, use 10:00
• tipo ∈ reuniao,ligacao,whatsapp,email,visita,proposta,followup,demonstracao,outro
• Máx. 5 ações por resposta; priorize o que destrava receita esta semana
• NÃO diga ao usuário para "copiar o JSON" — o bloco é técnico
• Se não houver ação de agenda concreta, NÃO emita o bloco`;
}
