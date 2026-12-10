import assert from 'node:assert/strict';
import test from 'node:test';
import { parseStageConfig } from '@/lib/funnel/stage-config';
import {
  buildCopilotTasks, copilotDay, copilotGuidance, dailyCopilotQueue, parseCopilotRecord,
  summarizeCopilot, validateCopilotInput,
  type CopilotAppointment, type CopilotDeal, type CopilotRecord,
} from '../copilot';

const now = new Date('2026-12-10T18:00:00Z');
const day = '2026-12-10';
const stages = parseStageConfig(null);
const uuid = (id: number) => `d0000000-0000-4000-8000-${String(id).padStart(12, '0')}`;

function deal(index: number, patch: Partial<CopilotDeal> = {}): CopilotDeal {
  return {
    id: uuid(index), title: `Negócio ${index}`, ownerId: uuid(101), stage: 'PROPOSTA_ENVIADA',
    value: null, contactEmail: null, contactPhone: null, expectedCloseDate: null, ...patch,
  };
}

function appointment(index: number, opportunity: number, scheduled_at: string, tipo = 'followup'): CopilotAppointment {
  return { id: uuid(index), opportunity_id: uuid(opportunity), scheduled_at, tipo };
}

function record(index: number, patch: Partial<CopilotRecord> = {}): CopilotRecord {
  return {
    dealId: uuid(index), day, outcome: 'no_commitment', nextStep: null, nextStepDate: null, reason: null, ...patch,
  };
}

test('only active, actionable signals create tasks and stage is not guessed from probability', () => {
  const rows = [
    deal(1), deal(2, { stage: 'LEADS' }), deal(3, { stage: 'GANHO' }),
    deal(4, { expectedCloseDate: '2026-12-18' }), deal(5, { stage: 'PERDIDO' }),
    deal(6, { stage: 'col_hidden' }), deal(7, { stage: 'col_custom' }), deal(8, { stage: 'LEADS' }),
  ];
  const stageConfig = [
    ...stages,
    { ...stages[3], id: 'col_hidden', hidden: true },
    { ...stages[4], id: 'col_custom', label: 'Jurídico' },
  ];
  const appts = [2, 3, 5, 6].map((id) => appointment(20 + id, id, '2026-12-09T14:00:00Z'));
  appts.push(appointment(28, 8, '2026-12-09T14:00:00Z', 'reuniao'));
  const tasks = buildCopilotTasks(rows, appts, [], stageConfig, now);
  assert.deepEqual(tasks.map((task) => [task.deal.id, task.signal]), [
    [uuid(2), 'overdue_followup'], [uuid(1), 'proposal_no_date'],
  ]);
});

test('an upcoming appointment replaces old follow-up urgency and informs the recommendation', () => {
  const overdue = appointment(21, 1, '2026-12-09T14:00:00Z');
  const later = appointment(22, 1, '2026-12-14T14:00:00Z', 'reuniao');
  const earlier = appointment(23, 1, '2026-12-12T01:00:00Z', 'reuniao');
  const [task] = buildCopilotTasks([deal(1)], [later, overdue, earlier], [], stages, now);
  assert.equal(task.signal, 'proposal_no_date');
  assert.equal(task.nextAppointment?.id, earlier.id);
  assert.equal(task.suggestedDate, '2026-12-11');
  assert.match(copilotGuidance(task).nextMove, /compromisso já marcado/);

  const earlyStage = buildCopilotTasks([deal(1, { stage: 'LEADS' })], [earlier, overdue], [], stages, now);
  assert.deepEqual(earlyStage, []);
});

test('taking the queue again does not exceed three actions for the day', () => {
  const deals = [deal(1), deal(2, { value: 10000 }), deal(3, { value: 20000 }), deal(4), deal(5)];
  const all = buildCopilotTasks(deals, [appointment(24, 4, '2026-12-09T14:00:00Z')], [], stages, now);
  assert.deepEqual(dailyCopilotQueue(all, [], day).tasks.map((task) => task.deal.id), [uuid(4), uuid(3), uuid(2)]);

  const records = [record(4), record(3, { outcome: 'not_relevant', reason: 'Já confirmado pelo cliente' })];
  const remaining = buildCopilotTasks(deals, [], records, stages, now);
  const queue = dailyCopilotQueue(remaining, records, day);
  assert.equal(queue.todayCount, 2);
  assert.deepEqual(queue.tasks.map((task) => task.deal.id), [uuid(2)]);
  assert.equal(dailyCopilotQueue(remaining, [...records, record(2)], day).tasks.length, 0);
});

test('commitments suppress new prompts through the agreed day, but no reply does not', () => {
  const records = [
    record(1, { day: '2026-12-01', outcome: 'confirmed', nextStep: 'Reunião', nextStepDate: day }),
    record(2, { day: '2026-12-09', outcome: 'confirmed', nextStep: 'Retorno', nextStepDate: '2026-12-09' }),
    record(3, { day: '2026-12-09' }),
    record(4),
  ];
  const tasks = buildCopilotTasks([deal(1), deal(2), deal(3), deal(4)], [], records, stages, now);
  assert.deepEqual(tasks.map((task) => task.deal.id), [uuid(2), uuid(3)]);
});

test('a commercial advance requires both the agreed action and a valid current/future date', () => {
  const input = { dealId: uuid(1), day, outcome: 'confirmed', nextStep: '  Cliente vai revisar  ', nextStepDate: '2026-12-11' };
  assert.deepEqual(validateCopilotInput(input, day), {
    ...input, nextStep: 'Cliente vai revisar', reason: null,
  });
  for (const patch of [
    { nextStep: '   ' }, { nextStepDate: null }, { nextStepDate: '2026-12-09' },
    { nextStepDate: '2026-12-32' }, { day: '2026-12-09' }, { dealId: 'other' },
    { outcome: 'not_relevant', reason: '' }, { outcome: 'toString' },
  ]) {
    assert.equal(validateCopilotInput({ ...input, ...patch }, day), null);
  }
  assert.equal(validateCopilotInput({ ...input, outcome: 'no_commitment' }, day)?.nextStepDate, null);
  assert.equal(parseCopilotRecord(uuid(1), { ...input, version: 0 }), null);
  assert.equal(parseCopilotRecord(uuid(1), { ...input, version: 1 })?.outcome, 'confirmed');
});

test('manager metric counts unique worked deals and excludes dismissals and old records', () => {
  const positive = record(1, { day: '2026-12-05', outcome: 'confirmed', nextStep: 'Retorno', nextStepDate: day });
  assert.deepEqual(summarizeCopilot([
    positive, record(1), record(2), record(3, { outcome: 'not_relevant', reason: 'Não se aplica' }),
    record(4, { day: '2026-12-03' }), record(5, { day: '2026-12-11' }),
  ], day), { treated: 2, confirmed: 1, notRelevant: 1 });
});

test('the queue changes days at São Paulo midnight, not UTC midnight', () => {
  assert.equal(copilotDay(new Date('2026-12-11T02:59:59Z')), day);
  assert.equal(copilotDay(new Date('2026-12-11T03:00:00Z')), '2026-12-11');
});
