import type { AppointmentTipo } from '@/components/board/types';
import { APPOINTMENT_TIPOS } from '@/components/board/types';
import {
  APP_TIMEZONE,
  buildScheduledAt,
  normalizeScheduledAt,
  suggestNextApptDateKey,
  todayInAppTz,
} from '@/lib/appointments/datetime';
import type { FunnelStageConfig } from '@/lib/funnel/stage-config';
import { isValueDeferred } from '@/lib/funnel/value-deferred';

export const CEO_ACTION_KINDS = [
  'schedule_appointment',
  'reschedule_appointment',
  'complete_appointment',
  'update_deal_value',
  'move_deal_stage',
  'add_deal_note',
  'draft_message',
] as const;

export type CeoActionKind = (typeof CEO_ACTION_KINDS)[number];
export type CeoActionDomain = 'agenda' | 'funil' | 'mensagem';

const TIPO_SET = new Set<string>(APPOINTMENT_TIPOS.map((t) => t.id));
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ── Action Types ───────────────────────────────────────────────────────────────

export type ScheduleAppointmentAction = {
  kind: 'schedule_appointment';
  opportunityId: string;
  dealName: string;
  tipo: AppointmentTipo;
  title: string;
  scheduledAt: string;
  note?: string | null;
  reason?: string | null;
};

export type RescheduleAppointmentAction = {
  kind: 'reschedule_appointment';
  appointmentId: string;
  opportunityId?: string | null;
  dealName?: string | null;
  tipo: AppointmentTipo;
  title: string;
  scheduledAt: string;
  note?: string | null;
  reason?: string | null;
};

export type CompleteAppointmentAction = {
  kind: 'complete_appointment';
  appointmentId: string;
  opportunityId?: string | null;
  dealName?: string | null;
  title: string;
  reason?: string | null;
};

export type UpdateDealValueAction = {
  kind: 'update_deal_value';
  opportunityId: string;
  dealName: string;
  value: number | null;
  valueDeferred: boolean;
  reason?: string | null;
};

export type MoveDealStageAction = {
  kind: 'move_deal_stage';
  opportunityId: string;
  dealName: string;
  currentStage: string;
  targetStage: string;
  lostReason?: string | null;
  reason?: string | null;
};

export type AddDealNoteAction = {
  kind: 'add_deal_note';
  opportunityId: string;
  dealName: string;
  note: string;
  append: boolean;
  reason?: string | null;
};

export type DraftMessageAction = {
  kind: 'draft_message';
  opportunityId: string;
  dealName: string;
  channel: 'whatsapp' | 'email';
  recipientName?: string | null;
  recipientEmail?: string | null;
  recipientPhone?: string | null;
  subject?: string | null;
  body: string;
  reason?: string | null;
};

export type ProposedCeoAction =
  | ScheduleAppointmentAction
  | RescheduleAppointmentAction
  | CompleteAppointmentAction
  | UpdateDealValueAction
  | MoveDealStageAction
  | AddDealNoteAction
  | DraftMessageAction;

// ── Grounding Context Types ────────────────────────────────────────────────────

export type ActionDealRecord = {
  id: string;
  title: string;
  stage: string;
  value: number | null;
  description: string | null;
  custom_fields: Record<string, unknown> | null;
  updated_at: string | null;
  next_appointment?: string | null;
  next_appt_tipo?: string | null;
  contact_name?: string | null;
  contact_company?: string | null;
  contact_email?: string | null;
  contact_phone?: string | null;
};

export type ActionAppointmentRecord = {
  id: string;
  titulo: string;
  tipo: string;
  scheduledAt: string;
  dealNome: string | null;
  dealEtapa: string | null;
  opportunityId: string | null;
};

export type CeoActionGroundingContext = {
  deals: ActionDealRecord[];
  appointments: ActionAppointmentRecord[];
  stageConfig: FunnelStageConfig[];
};

// ── Helpers ────────────────────────────────────────────────────────────────────

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value.trim());
}

function asText(value: unknown, max = 160): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.trim().replace(/[ \t]+/g, ' ');
  if (!cleaned) return null;
  return cleaned.slice(0, max);
}

function asMultiline(value: unknown, max = 1200): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return null;
  return cleaned.slice(0, max);
}

function asTipo(value: unknown): AppointmentTipo | null {
  if (typeof value !== 'string') return null;
  const t = value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
  if (TIPO_SET.has(t)) return t as AppointmentTipo;
  if (t === 'retorno' || t === 'follow-up' || t === 'follow up') return 'followup';
  if (t === 'demo' || t === 'apresentacao') return 'demonstracao';
  if (t === 'call' || t === 'telefone') return 'ligacao';
  if (t === 'e-mail' || t === 'mail') return 'email';
  return null;
}

function asIsoDateTime(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return normalizeScheduledAt(`${raw}T10:00:00-03:00`);
  }
  const normalized = normalizeScheduledAt(raw);
  if (Number.isNaN(Date.parse(normalized))) return null;
  return normalized;
}

function asPositiveNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.round(value * 100) / 100;
  }
  if (typeof value === 'string') {
    const cleaned = value
      .replace(/R\$/gi, '')
      .replace(/\s+/g, '')
      .replace(/\.(?=\d{3}(?:\D|$))/g, '')
      .replace(',', '.');
    const n = Number(cleaned);
    if (Number.isFinite(n) && n > 0) return Math.round(n * 100) / 100;
  }
  return null;
}

function dealDisplayName(d: ActionDealRecord): string {
  return (d.contact_company?.trim() || d.contact_name?.trim() || d.title || 'Negócio').trim();
}

function normalizeStageKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function resolveStageFromConfig(
  rawStage: string,
  stageConfig: FunnelStageConfig[],
): FunnelStageConfig | null {
  const exact = stageConfig.find((s) => s.id === rawStage);
  if (exact) return exact;

  const target = normalizeStageKey(rawStage);
  if (!target) return null;

  for (const s of stageConfig) {
    if (normalizeStageKey(s.id) === target || normalizeStageKey(s.label) === target) {
      return s;
    }
  }

  for (const s of stageConfig) {
    const idNorm = normalizeStageKey(s.id);
    const labelNorm = normalizeStageKey(s.label);
    if (
      (labelNorm && (labelNorm.includes(target) || target.includes(labelNorm))) ||
      (idNorm && (idNorm.includes(target) || target.includes(idNorm)))
    ) {
      return s;
    }
  }

  return null;
}

function isStageWon(stage: FunnelStageConfig): boolean {
  return stage.prob === 100 || /^ganh/i.test(stage.id) || /^ganh/i.test(stage.label);
}

function isStageLost(stage: FunnelStageConfig): boolean {
  return (
    (stage.prob === 0 && /perd/i.test(stage.label)) ||
    /^perd/i.test(stage.id) ||
    /^perd/i.test(stage.label)
  );
}

function normalizeKind(raw: unknown): CeoActionKind | null {
  if (typeof raw !== 'string') return null;
  const k = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  switch (k) {
    case 'schedule_appointment':
    case 'schedule':
    case 'agendar':
      return 'schedule_appointment';
    case 'reschedule_appointment':
    case 'reschedule':
    case 'remarcar':
      return 'reschedule_appointment';
    case 'complete_appointment':
    case 'complete':
    case 'done':
    case 'marcar_feito':
      return 'complete_appointment';
    case 'update_deal_value':
    case 'update_value':
    case 'set_value':
    case 'definir_valor':
      return 'update_deal_value';
    case 'move_deal_stage':
    case 'move_stage':
    case 'change_stage':
    case 'mover_etapa':
    case 'descartar':
      return 'move_deal_stage';
    case 'add_deal_note':
    case 'add_note':
    case 'update_note':
    case 'registrar_nota':
      return 'add_deal_note';
    case 'draft_message':
    case 'draft_whatsapp':
    case 'draft_email':
    case 'mensagem':
      return 'draft_message';
    default:
      return null;
  }
}

// ── JSON Extraction + Grounding ────────────────────────────────────────────────

function extractJsonObject(raw: string): unknown | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const fence = trimmed.match(/```(?:json)?\s*\n([\s\S]*?)```/i);
  const candidate = fence ? fence[1].trim() : trimmed;

  const attempts = [candidate];
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    attempts.push(candidate.slice(firstBrace, lastBrace + 1));
  }
  const firstBracket = candidate.indexOf('[');
  const lastBracket = candidate.lastIndexOf(']');
  if (firstBracket >= 0 && lastBracket > firstBracket) {
    attempts.push(candidate.slice(firstBracket, lastBracket + 1));
  }

  for (const text of attempts) {
    try {
      return JSON.parse(text);
    } catch {
      try {
        return JSON.parse(text.replace(/,\s*([}\]])/g, '$1'));
      } catch {
        // continue
      }
    }
  }
  return null;
}

function groundSingleAction(
  raw: Record<string, unknown>,
  dealMap: Map<string, ActionDealRecord>,
  apptMap: Map<string, ActionAppointmentRecord>,
  stageConfig: FunnelStageConfig[],
): ProposedCeoAction | null {
  const kind = normalizeKind(raw.kind ?? raw.type ?? raw.action);
  if (!kind) return null;

  const reason = asText(raw.reason ?? raw.motivo_acao ?? raw.justificativa, 180);
  const rawOppId = raw.opportunityId ?? raw.opportunity_id ?? raw.dealId ?? raw.deal_id;
  const opp = isUuid(rawOppId) ? dealMap.get(rawOppId.trim().toLowerCase()) ?? null : null;

  if (kind === 'schedule_appointment') {
    if (!opp) return null;
    const tipo = asTipo(raw.tipo ?? raw.appointment_tipo) ?? 'ligacao';
    const title = asText(raw.title ?? raw.titulo, 120);
    const scheduledAt =
      asIsoDateTime(raw.scheduledAt ?? raw.scheduled_at ?? raw.when) ??
      buildScheduledAt(suggestNextApptDateKey(todayInAppTz()), '10:00');
    if (!title) return null;
    return {
      kind: 'schedule_appointment',
      opportunityId: opp.id,
      dealName: dealDisplayName(opp),
      tipo,
      title,
      scheduledAt,
      note: asText(raw.note ?? raw.nota, 300),
      reason,
    };
  }

  if (kind === 'reschedule_appointment') {
    const rawApptId = raw.appointmentId ?? raw.appointment_id ?? raw.apptId ?? raw.appt_id;
    const appt = isUuid(rawApptId) ? apptMap.get(rawApptId.trim().toLowerCase()) ?? null : null;
    if (!appt) return null;
    const scheduledAt =
      asIsoDateTime(raw.scheduledAt ?? raw.scheduled_at ?? raw.when) ??
      buildScheduledAt(suggestNextApptDateKey(todayInAppTz()), '10:00');
    const linkedOpp = appt.opportunityId
      ? dealMap.get(appt.opportunityId.toLowerCase()) ?? null
      : null;
    return {
      kind: 'reschedule_appointment',
      appointmentId: appt.id,
      opportunityId: linkedOpp?.id ?? null,
      dealName: linkedOpp ? dealDisplayName(linkedOpp) : appt.dealNome,
      tipo: asTipo(raw.tipo) ?? asTipo(appt.tipo) ?? 'ligacao',
      title: asText(raw.title ?? raw.titulo, 120) ?? appt.titulo,
      scheduledAt,
      note: asText(raw.note ?? raw.nota, 300),
      reason,
    };
  }

  if (kind === 'complete_appointment') {
    const rawApptId = raw.appointmentId ?? raw.appointment_id ?? raw.apptId ?? raw.appt_id;
    const appt = isUuid(rawApptId) ? apptMap.get(rawApptId.trim().toLowerCase()) ?? null : null;
    if (!appt) return null;
    const linkedOpp = appt.opportunityId
      ? dealMap.get(appt.opportunityId.toLowerCase()) ?? null
      : null;
    return {
      kind: 'complete_appointment',
      appointmentId: appt.id,
      opportunityId: linkedOpp?.id ?? null,
      dealName: linkedOpp ? dealDisplayName(linkedOpp) : appt.dealNome,
      title: asText(raw.title ?? raw.titulo, 120) ?? appt.titulo,
      reason,
    };
  }

  if (kind === 'update_deal_value') {
    if (!opp) return null;
    const valueDeferred = raw.valueDeferred === true || raw.value_deferred === true;
    const value = valueDeferred ? null : asPositiveNumber(raw.value ?? raw.valor);
    // Allow proposing an empty editable value card ONLY when the deal is actually missing a value
    const currentlyMissing = !(opp.value && opp.value > 0) && !isValueDeferred(opp.custom_fields);
    if (!valueDeferred && value === null && !currentlyMissing) return null;
    return {
      kind: 'update_deal_value',
      opportunityId: opp.id,
      dealName: dealDisplayName(opp),
      value,
      valueDeferred,
      reason,
    };
  }

  if (kind === 'move_deal_stage') {
    if (!opp) return null;
    const rawTarget = asText(raw.targetStage ?? raw.target_stage ?? raw.stage ?? raw.etapa, 80);
    if (!rawTarget) return null;
    const resolvedTarget = resolveStageFromConfig(rawTarget, stageConfig);
    if (!resolvedTarget) return null;

    const currentResolved = resolveStageFromConfig(opp.stage, stageConfig);
    if (currentResolved && currentResolved.id === resolvedTarget.id) return null;

    // Never propose moving to Won without monetary value
    if (isStageWon(resolvedTarget) && !(opp.value && opp.value > 0)) return null;

    const lostReason = isStageLost(resolvedTarget)
      ? asText(raw.lostReason ?? raw.lost_reason ?? raw.motivo, 200) ??
        'Sem retorno / estagnado no funil'
      : null;

    return {
      kind: 'move_deal_stage',
      opportunityId: opp.id,
      dealName: dealDisplayName(opp),
      currentStage: currentResolved?.id ?? opp.stage,
      targetStage: resolvedTarget.id,
      lostReason,
      reason,
    };
  }

  if (kind === 'add_deal_note') {
    if (!opp) return null;
    const note = asMultiline(raw.note ?? raw.nota ?? raw.content, 800);
    if (!note) return null;
    return {
      kind: 'add_deal_note',
      opportunityId: opp.id,
      dealName: dealDisplayName(opp),
      note,
      append: raw.append !== false,
      reason,
    };
  }

  // draft_message
  if (!opp) return null;
  const rawKindStr = String(raw.kind ?? raw.type ?? '').toLowerCase();
  const rawChannel = String(raw.channel ?? raw.canal ?? '').trim().toLowerCase();
  const channel: 'whatsapp' | 'email' =
    rawChannel === 'email' || rawChannel === 'e-mail' || rawKindStr === 'draft_email'
      ? 'email'
      : 'whatsapp';
  const body = asMultiline(raw.body ?? raw.mensagem ?? raw.message ?? raw.text, 1200);
  if (!body) return null;
  const subject =
    channel === 'email'
      ? asText(raw.subject ?? raw.assunto, 140) ?? `Próximo passo — ${dealDisplayName(opp)}`
      : null;

  return {
    kind: 'draft_message',
    opportunityId: opp.id,
    dealName: dealDisplayName(opp),
    channel,
    recipientName: opp.contact_name ?? null,
    recipientEmail: opp.contact_email ?? null,
    recipientPhone: opp.contact_phone ?? null,
    subject,
    body,
    reason,
  };
}

/** Parse and strictly ground the JSON response from the decoupled action extractor call. */
export function parseStructuredActionsResponse(
  rawResponse: string,
  ctx: CeoActionGroundingContext,
  limit = 4,
): ProposedCeoAction[] {
  const parsed = extractJsonObject(rawResponse);
  if (!parsed) return [];

  const list: unknown[] = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' && Array.isArray((parsed as { actions?: unknown }).actions)
      ? (parsed as { actions: unknown[] }).actions
      : [];

  if (list.length === 0) return [];

  const dealMap = new Map(ctx.deals.map((d) => [d.id.toLowerCase(), d]));
  const apptMap = new Map(ctx.appointments.map((a) => [a.id.toLowerCase(), a]));

  const out: ProposedCeoAction[] = [];
  const seen = new Set<string>();

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const grounded = groundSingleAction(
      item as Record<string, unknown>,
      dealMap,
      apptMap,
      ctx.stageConfig,
    );
    if (!grounded) continue;

    const entityId =
      'appointmentId' in grounded ? grounded.appointmentId : grounded.opportunityId;
    const dedupeKey =
      grounded.kind === 'draft_message'
        ? `${grounded.kind}:${grounded.channel}:${entityId}`
        : `${grounded.kind}:${entityId}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    out.push(grounded);
    if (out.length >= limit) break;
  }

  return out;
}

// ── Decoupled Structured Action Extractor Prompt ───────────────────────────────

function extractMentionedDealIds(text: string): Set<string> {
  const ids = new Set<string>();
  const re = /\[id:\s*([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\]/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    ids.add(m[1].toLowerCase());
  }
  return ids;
}

export function buildActionExtractorMessages(params: {
  userQuestion: string;
  assistantReply: string;
  deals: ActionDealRecord[];
  upcomingAppointments: ActionAppointmentRecord[];
  overdueAppointments: ActionAppointmentRecord[];
  stageConfig: FunnelStageConfig[];
}): Array<{ role: 'system' | 'user'; content: string }> {
  const {
    userQuestion,
    assistantReply,
    deals,
    upcomingAppointments,
    overdueAppointments,
    stageConfig,
  } = params;

  const now = new Date();
  const todayBr = now.toLocaleDateString('en-CA', { timeZone: APP_TIMEZONE });
  const weekdayBr = now.toLocaleDateString('pt-BR', {
    weekday: 'long',
    timeZone: APP_TIMEZONE,
  });

  const mentioned = extractMentionedDealIds(assistantReply);
  const selectedDeals: ActionDealRecord[] = [];
  const addedIds = new Set<string>();

  for (const d of deals) {
    if (mentioned.has(d.id.toLowerCase())) {
      selectedDeals.push(d);
      addedIds.add(d.id.toLowerCase());
    }
  }
  for (const d of deals) {
    if (selectedDeals.length >= 12) break;
    if (addedIds.has(d.id.toLowerCase())) continue;
    selectedDeals.push(d);
    addedIds.add(d.id.toLowerCase());
  }

  const dealsJson = selectedDeals.map((d) => ({
    opportunityId: d.id,
    empresa: dealDisplayName(d),
    etapa: d.stage,
    valor: d.value,
    posFechamento: isValueDeferred(d.custom_fields),
    proxCompromisso: d.next_appointment ?? null,
    contato: d.contact_name ?? null,
    email: d.contact_email ?? null,
    telefone: d.contact_phone ?? null,
    nota: d.description ? d.description.slice(0, 140) : null,
  }));

  const stagesJson = stageConfig
    .filter((s) => !s.hidden)
    .map((s) => ({
      id: s.id,
      label: s.label,
      won: isStageWon(s),
      lost: isStageLost(s),
    }));

  const overdueJson = overdueAppointments.slice(0, 10).map((a) => ({
    appointmentId: a.id,
    titulo: a.titulo,
    tipo: a.tipo,
    quando: a.scheduledAt,
    opportunityId: a.opportunityId,
    empresa: a.dealNome,
  }));

  const upcomingJson = upcomingAppointments.slice(0, 10).map((a) => ({
    appointmentId: a.id,
    titulo: a.titulo,
    tipo: a.tipo,
    quando: a.scheduledAt,
    opportunityId: a.opportunityId,
    empresa: a.dealNome,
  }));

  const system = `Você converte recomendações comerciais do RainMaker em até 4 ações executáveis no CRM.
Responda APENAS com um objeto JSON válido no formato {"actions":[...]} — sem texto antes ou depois, sem markdown.

HOJE (Brasília -03:00): ${todayBr} (${weekdayBr})

Tipos permitidos em "actions":
1. schedule_appointment: {"kind":"schedule_appointment","opportunityId":"<uuid>","tipo":"ligacao|reuniao|whatsapp|email|visita|proposta|followup|demonstracao|outro","title":"...","scheduledAt":"YYYY-MM-DDTHH:mm:00-03:00","note":"...","reason":"..."}
2. reschedule_appointment: {"kind":"reschedule_appointment","appointmentId":"<uuid>","tipo":"...","title":"...","scheduledAt":"YYYY-MM-DDTHH:mm:00-03:00","reason":"..."}
3. complete_appointment: {"kind":"complete_appointment","appointmentId":"<uuid>","reason":"..."}
4. update_deal_value: {"kind":"update_deal_value","opportunityId":"<uuid>","value":null,"valueDeferred":false,"reason":"..."} (use valueDeferred:true só se o contexto indicar valor pós-fechamento; se valor for desconhecido mas precisa cadastrar, use value:null e valueDeferred:false)
5. move_deal_stage: {"kind":"move_deal_stage","opportunityId":"<uuid>","targetStage":"<id da etapa>","lostReason":"obrigatório se etapa lost=true","reason":"..."}
6. add_deal_note: {"kind":"add_deal_note","opportunityId":"<uuid>","note":"texto conciso em PT-BR","append":true,"reason":"..."}
7. draft_message: {"kind":"draft_message","opportunityId":"<uuid>","channel":"whatsapp|email","subject":"só para email","body":"mensagem curta, natural, pronta para enviar em PT-BR","reason":"..."}

Regras estritas:
• Use SOMENTE opportunityId, appointmentId e targetStage presentes nos dados abaixo — nunca invente IDs.
• Alinhe as ações ao que a resposta da IA acabou de recomendar para o usuário.
• Se um negócio JÁ tem proxCompromisso futuro, NÃO proponha schedule_appointment duplicado — prefira draft_message (confirmar/preparar a reunião), add_deal_note (pauta/próximo passo), update_deal_value (se valor=null e posFechamento=false) ou move_deal_stage.
• Para negócios que a análise recomendou descartar/perder, proponha move_deal_stage para a etapa com lost=true com lostReason objetivo.
• Nunca proponha mover para a mesma etapa atual, nem para etapa won=true sem valor > 0.
• Em draft_message: escreva mensagem real, direta e educada em português brasileiro (nunca placeholder "[inserir texto]"). Use channel="email" quando o negócio tiver email e fizer sentido formal/proposta; use channel="whatsapp" para confirmação rápida ou reativação.
• Se a pergunta não pedir nem justificar ação no CRM, retorne {"actions":[]}.
• Máximo 4 ações, priorizando maior impacto imediato.`;

  const user = `PERGUNTA DO USUÁRIO:
${userQuestion}

ANÁLISE GERADA PELA IA:
${assistantReply.slice(0, 2800)}

ETAPAS DO FUNIL:
${JSON.stringify(stagesJson)}

NEGÓCIOS RELEVANTES:
${JSON.stringify(dealsJson)}

COMPROMISSOS ATRASADOS:
${JSON.stringify(overdueJson)}

COMPROMISSOS PRÓXIMOS 7 DIAS:
${JSON.stringify(upcomingJson)}`;

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

// ── UI Display & Deep-Link Helpers ─────────────────────────────────────────────

export function ceoActionDomain(kind: CeoActionKind): CeoActionDomain {
  if (
    kind === 'schedule_appointment' ||
    kind === 'reschedule_appointment' ||
    kind === 'complete_appointment'
  ) {
    return 'agenda';
  }
  if (kind === 'draft_message') return 'mensagem';
  return 'funil';
}

export function ceoActionLabel(action: ProposedCeoAction): string {
  switch (action.kind) {
    case 'schedule_appointment':
      return 'Agendar';
    case 'reschedule_appointment':
      return 'Remarcar';
    case 'complete_appointment':
      return 'Concluir';
    case 'update_deal_value':
      return 'Definir valor';
    case 'move_deal_stage':
      return 'Mover etapa';
    case 'add_deal_note':
      return 'Registrar nota';
    case 'draft_message':
      return action.channel === 'email' ? 'Rascunho de e-mail' : 'Rascunho de WhatsApp';
  }
}

export function ceoActionHint(action: ProposedCeoAction): string {
  switch (action.kind) {
    case 'schedule_appointment':
      return 'Criar compromisso vinculado ao negócio';
    case 'reschedule_appointment':
      return 'Atualizar data e hora na agenda';
    case 'complete_appointment':
      return 'Marcar compromisso como concluído';
    case 'update_deal_value':
      return 'Atualizar valor ou marcar pós-fechamento';
    case 'move_deal_stage':
      return 'Alterar etapa no funil com registro no histórico';
    case 'add_deal_note':
      return 'Salvar nota/pauta no negócio';
    case 'draft_message':
      return action.channel === 'email'
        ? 'Revisar e abrir no compositor de E-mails'
        : 'Revisar e abrir no WhatsApp (envio manual)';
  }
}

export function formatTipoLabel(tipo: AppointmentTipo | string): string {
  const found = APPOINTMENT_TIPOS.find((t) => t.id === tipo);
  return found?.label ?? tipo;
}

/** Build a `https://wa.me/...` link from a Brazilian or international phone string. */
export function buildWhatsAppUrl(phone: string | null | undefined, message: string): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, '');
  if (!digits || digits.length < 8) return null;
  // Normalize Brazilian numbers (10 or 11 local digits → prepend country code 55)
  if ((digits.length === 10 || digits.length === 11) && !digits.startsWith('55')) {
    digits = `55${digits}`;
  }
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

/** Build an in-app `/emails` URL that opens the compose modal pre-populated. */
export function buildEmailComposeHref(params: {
  to?: string | null;
  subject?: string | null;
  body: string;
  opportunityId?: string | null;
}): string {
  const sp = new URLSearchParams();
  sp.set('compose', '1');
  if (params.to?.trim()) sp.set('to', params.to.trim());
  if (params.subject?.trim()) sp.set('subject', params.subject.trim());
  if (params.body.trim()) sp.set('body', params.body.trim());
  if (params.opportunityId?.trim()) sp.set('opportunityId', params.opportunityId.trim());
  return `/emails?${sp.toString()}`;
}
