import { addDaysToDateKey, APP_TIMEZONE } from '@/lib/appointments/datetime';
import { isActiveStage } from '@/lib/ceo/stage-utils';
import { resolveStageId, type FunnelStageConfig } from '@/lib/funnel/stage-config';

export const COPILOT_ENTITY = 'rm_copilot';
export const COPILOT_DAILY_LIMIT = 3;
export const COPILOT_WINDOW_DAYS = 7;

export const OUTCOME_LABELS = {
  confirmed: 'Próximo passo aceito',
  no_commitment: 'Sem próximo passo aceito',
  not_relevant: 'Sugestão não se aplica',
} as const;

export type CopilotOutcome = keyof typeof OUTCOME_LABELS;
export type CopilotSignal = 'overdue_followup' | 'proposal_no_date';

export type CopilotDeal = {
  id: string;
  title: string;
  stage: string;
  ownerId: string;
  value: number | null;
  expectedCloseDate: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
};

export type CopilotAppointment = {
  id: string;
  opportunity_id: string;
  tipo: string;
  scheduled_at: string;
};

export type CopilotRecord = {
  dealId: string;
  day: string;
  outcome: CopilotOutcome;
  nextStep: string | null;
  nextStepDate: string | null;
  reason: string | null;
};

export type CopilotTask = {
  deal: CopilotDeal;
  stage: string;
  signal: CopilotSignal;
  appointment: CopilotAppointment | null;
  nextAppointment: CopilotAppointment | null;
  suggestedDate: string;
};

export type RecordCopilotInput = {
  dealId: string;
  day: string;
  outcome: CopilotOutcome;
  nextStep: string | null;
  nextStepDate: string | null;
  reason: string | null;
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !DAY.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function copilotDay(now: Date) {
  return now.toLocaleDateString('en-CA', { timeZone: APP_TIMEZONE });
}

export function copilotWindowStart(day: string) {
  return addDaysToDateKey(day, 1 - COPILOT_WINDOW_DAYS);
}

function isOutcome(value: unknown): value is CopilotOutcome {
  return typeof value === 'string' && Object.hasOwn(OUTCOME_LABELS, value);
}

function parseOutcomeFields(row: Record<string, unknown>, minimumDate: string) {
  const { outcome, nextStepDate } = row;
  if (!isOutcome(outcome)) return null;
  const nextStep = typeof row.nextStep === 'string' ? row.nextStep.trim() : '';
  const reason = typeof row.reason === 'string' ? row.reason.trim() : '';
  if (outcome === 'confirmed') {
    if (!nextStep || nextStep.length > 240 || !isDate(nextStepDate) || nextStepDate < minimumDate) return null;
    return { outcome, nextStep, nextStepDate, reason: null };
  }
  if (outcome === 'not_relevant') {
    if (!reason || reason.length > 240) return null;
    return { outcome, nextStep: null, nextStepDate: null, reason };
  }
  return { outcome, nextStep: null, nextStepDate: null, reason: null };
}

export function validateCopilotInput(input: unknown, today: string): RecordCopilotInput | null {
  if (!input || typeof input !== 'object') return null;
  const row = input as Record<string, unknown>;
  if (typeof row.dealId !== 'string' || !UUID.test(row.dealId) || row.day !== today) return null;
  const fields = parseOutcomeFields(row, today);
  return fields ? { dealId: row.dealId.toLowerCase(), day: today, ...fields } : null;
}

export function parseCopilotRecord(dealId: string, metadata: unknown): CopilotRecord | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const row = metadata as Record<string, unknown>;
  if (row.version !== 1 || !isDate(row.day)) return null;
  const fields = parseOutcomeFields(row, row.day);
  return fields ? { dealId, day: row.day, ...fields } : null;
}

function stageKey(value: string) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase().replace(/[\s_-]+/g, ' ');
}

const PROPOSAL_NAMES = new Set(['proposta', 'proposta enviada', 'negociacao', 'fechamento']);

export function isCopilotActiveDeal(deal: Pick<CopilotDeal, 'stage'>, stages: FunnelStageConfig[]) {
  const stage = stages.find((item) => item.id === resolveStageId(deal.stage, stages));
  return Boolean(stage && !stage.hidden && isActiveStage(deal.stage, stages));
}

export function buildCopilotTasks(
  deals: readonly CopilotDeal[],
  appointments: readonly CopilotAppointment[],
  records: readonly CopilotRecord[],
  stages: FunnelStageConfig[],
  now: Date,
): CopilotTask[] {
  const today = copilotDay(now);
  const suppressed = new Set(records.filter((row) =>
    row.day === today || (row.outcome === 'confirmed' && row.nextStepDate && row.nextStepDate >= today),
  ).map((row) => row.dealId));
  const currentTime = now.getTime();
  const future = new Map<string, CopilotAppointment>();
  const overdue = new Map<string, CopilotAppointment>();
  for (const appointment of appointments) {
    const time = Date.parse(appointment.scheduled_at);
    if (!Number.isFinite(time)) continue;
    const target = time >= currentTime ? future : appointment.tipo === 'followup' ? overdue : null;
    const previous = target?.get(appointment.opportunity_id);
    if (!previous || time < Date.parse(previous.scheduled_at) ||
      (time === Date.parse(previous.scheduled_at) && appointment.id < previous.id)) {
      target?.set(appointment.opportunity_id, appointment);
    }
  }
  const stageById = new Map(stages.map((stage) => [stage.id, stage]));
  const tasks: CopilotTask[] = [];
  for (const deal of deals) {
    if (!isCopilotActiveDeal(deal, stages) || suppressed.has(deal.id)) continue;
    const stage = stageById.get(resolveStageId(deal.stage, stages));
    if (!stage) continue;
    const nextAppointment = future.get(deal.id) ?? null;
    const appointment = nextAppointment ? null : overdue.get(deal.id) ?? null;
    const proposal = [deal.stage, stage.id, stage.label].some((value) => PROPOSAL_NAMES.has(stageKey(value)));
    if (!appointment && (!proposal || deal.expectedCloseDate)) continue;
    tasks.push({
      deal,
      stage: stage.label,
      signal: appointment ? 'overdue_followup' : 'proposal_no_date',
      appointment,
      nextAppointment,
      suggestedDate: nextAppointment ? copilotDay(new Date(nextAppointment.scheduled_at)) : today,
    });
  }

  return tasks.sort((a, b) =>
    a.suggestedDate.localeCompare(b.suggestedDate) ||
    Number(b.appointment !== null) - Number(a.appointment !== null) ||
    (a.appointment && b.appointment ? Date.parse(a.appointment.scheduled_at) - Date.parse(b.appointment.scheduled_at) : 0) ||
    (b.deal.value ?? 0) - (a.deal.value ?? 0) ||
    a.deal.id.localeCompare(b.deal.id),
  );
}

export function summarizeCopilot(records: readonly CopilotRecord[], today: string) {
  const start = copilotWindowStart(today);
  const recent = records.filter((row) => row.day >= start && row.day <= today);
  const treated = new Set(recent.filter((row) => row.outcome !== 'not_relevant').map((row) => row.dealId));
  const confirmed = new Set(recent.filter((row) => row.outcome === 'confirmed').map((row) => row.dealId));
  return {
    treated: treated.size,
    confirmed: confirmed.size,
    notRelevant: recent.filter((row) => row.outcome === 'not_relevant').length,
  };
}

export function dailyCopilotQueue(tasks: readonly CopilotTask[], records: readonly CopilotRecord[], today: string) {
  const todayCount = new Set(records.filter((row) => row.day === today).map((row) => row.dealId)).size;
  return {
    todayCount,
    tasks: tasks.slice(0, Math.max(0, COPILOT_DAILY_LIMIT - todayCount)),
  };
}

export function copilotGuidance(task: CopilotTask) {
  if (task.signal === 'overdue_followup') {
    return {
      label: 'Follow-up vencido',
      nextMove: 'Retome o contato e proponha um próximo passo com data. Se já houve retorno, registre o que foi combinado.',
      subject: 'Próximo passo',
      message: 'Olá! Podemos retomar nossa conversa? Qual seria o próximo passo mais útil para vocês e em que data conseguimos avançar?',
    };
  }
  return {
    label: 'Decisão sem data no CRM',
    nextMove: task.nextAppointment
      ? 'Use o compromisso já marcado para confirmar quem decide e até quando.'
      : 'Confirme quem participa da decisão e combine uma data para o retorno sobre a proposta.',
    subject: 'Próximos passos da proposta',
    message: 'Olá! Queria alinhar a avaliação da proposta. Quem precisa participar da decisão e até quando podemos combinar um retorno?',
  };
}
