import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_GROQ_MODEL,
  GROQ_ACTION_MODELS,
  GROQ_ANALYSIS_MODELS,
  extractVisibleChoice,
  isModelUnavailableError,
  looksLikeReasoningDump,
  stitchContinuation,
} from '@/lib/ceo/ai-response';
import {
  buildActionExtractorMessages,
  buildEmailComposeHref,
  buildWhatsAppUrl,
  parseStructuredActionsResponse,
} from '@/lib/ceo/action-cards';
import { parseStageConfig } from '@/lib/funnel/stage-config';

const DEAL_A = '11111111-1111-4111-8111-111111111111';
const DEAL_B = '22222222-2222-4222-8222-222222222222';
const APPT_1 = '33333333-3333-4333-8333-333333333333';
const FAKE_ID = '99999999-9999-4999-8999-999999999999';

const stageConfig = parseStageConfig(null);

const mockDeals = [
  {
    id: DEAL_A,
    title: 'Banco Arbi',
    stage: 'Contato Inicial',
    value: null,
    description: null,
    updated_at: '2026-12-01T12:00:00Z',
    custom_fields: null,
    contact_name: 'Carlos Arbi',
    contact_company: 'Banco Arbi',
    contact_email: 'carlos@arbi.com.br',
    contact_phone: '(11) 99999-1234',
    next_appointment: '2026-12-15T14:00:00-03:00',
    next_appt_tipo: 'reuniao',
  },
  {
    id: DEAL_B,
    title: 'Hospital Vida',
    stage: 'Proposta',
    value: 45000,
    description: 'Proposta enviada',
    updated_at: '2026-12-05T12:00:00Z',
    custom_fields: null,
    contact_name: 'Ana Lima',
    contact_company: 'Hospital Vida',
    contact_email: 'ana@hospitalvida.com.br',
    contact_phone: '5511988887777',
    next_appointment: null,
    next_appt_tipo: null,
  },
];

const mockAppointments = [
  {
    id: APPT_1,
    titulo: 'Reunião de diagnóstico',
    tipo: 'reuniao',
    scheduledAt: '2026-12-08T10:00:00-03:00',
    dealNome: 'Banco Arbi',
    dealEtapa: 'Contato Inicial',
    opportunityId: DEAL_A,
  },
];

test('Groq model chain uses active Free/Developer models with proven gpt-oss-120b fallback', () => {
  assert.equal(DEFAULT_GROQ_MODEL, 'qwen/qwen3.8-27b');
  assert.ok(GROQ_ANALYSIS_MODELS.includes('openai/gpt-oss-120b'));
  assert.ok(GROQ_ACTION_MODELS.includes('openai/gpt-oss-20b'));
  assert.equal(
    isModelUnavailableError(404, 'The model `llama-3.3-70b-versatile` does not exist or you do not have access to it.'),
    true,
  );
  assert.equal(isModelUnavailableError(403, 'Contact Sales for Enterprise access'), true);
  assert.equal(isModelUnavailableError(429, 'Rate limit reached'), false);
});

test('extractVisibleChoice never leaks reasoning_content and strips <think> blocks', () => {
  const onlyReasoning = extractVisibleChoice({
    choices: [
      {
        finish_reason: 'length',
        message: {
          content: '',
          reasoning_content: 'The user asks for a briefing. Let us analyze the deals...',
        },
      },
    ],
  });
  assert.equal(onlyReasoning.content, '');
  assert.equal(onlyReasoning.finishReason, 'length');

  const withThinkTag = extractVisibleChoice({
    choices: [
      {
        finish_reason: 'stop',
        message: {
          content: '<think>Internal chain of thought</think>\n🧭 DIAGNÓSTICO\nCarteira saudável.',
        },
      },
    ],
  });
  assert.equal(withThinkTag.content, '🧭 DIAGNÓSTICO\nCarteira saudável.');
  assert.equal(withThinkTag.finishReason, 'stop');
  assert.equal(extractVisibleChoice({
    choices: [{ finish_reason: 'length', message: { content: '<think>Raciocínio interrompido' } }],
  }).content, '');
});

test('looksLikeReasoningDump catches English CoT and accepts PT-BR analysis', () => {
  assert.equal(
    looksLikeReasoningDump(
      "The user asks for a diagnostic of the pipeline. Let's analyze the deals and check the rules carefully.",
    ),
    true,
  );
  assert.equal(
    looksLikeReasoningDump(
      '🧭 DIAGNÓSTICO\nVocê tem 18 negócios ativos com agenda futura preenchida, mas sem valores definidos no funil.',
    ),
    false,
  );
});

test('stitchContinuation merges truncated responses cleanly without duplicating overlap', () => {
  const first = '🔥 FECHAR AGORA\n1. **Hospital Vida**\n→ Confirmar proposta comercial até';
  const cont = 'proposta comercial até sexta-feira com Ana Lima.';
  const stitched = stitchContinuation(first, cont);
  assert.equal(
    stitched,
    '🔥 FECHAR AGORA\n1. **Hospital Vida**\n→ Confirmar proposta comercial até sexta-feira com Ana Lima.',
  );
});

test('parseStructuredActionsResponse validates all 7 CRM action kinds and rejects hallucinations', () => {
  const rawJson = JSON.stringify({
    actions: [
      {
        kind: 'update_deal_value',
        opportunityId: DEAL_A,
        valueDeferred: true,
        reason: 'Ticket será fechado após diagnóstico',
      },
      {
        kind: 'move_deal_stage',
        opportunityId: DEAL_B,
        targetStage: 'Fechado Ganho',
        reason: 'Cliente aprovou proposta de R$ 45.000',
      },
      {
        kind: 'move_deal_stage',
        opportunityId: DEAL_A,
        targetStage: 'Fechado Ganho', // MUST BE REJECTED: no value on DEAL_A
        reason: 'Tentativa inválida sem valor',
      },
      {
        kind: 'move_deal_stage',
        opportunityId: DEAL_A,
        targetStage: 'Contato Inicial', // MUST BE REJECTED: same stage
        reason: 'No-op',
      },
      {
        kind: 'schedule_appointment',
        opportunityId: FAKE_ID, // MUST BE REJECTED: hallucinated UUID
        tipo: 'followup',
        title: 'Follow-up fantasma',
        scheduledAt: '2026-12-12T10:00:00-03:00',
      },
      {
        kind: 'add_deal_note',
        opportunityId: DEAL_A,
        note: 'Pauta: validar escopo, prazo e orçamento estimado.',
        append: true,
        reason: 'Preparar reunião agendada',
      },
      {
        kind: 'draft_message',
        opportunityId: DEAL_A,
        channel: 'whatsapp',
        body: 'Olá Carlos, tudo bem? Confirmando nossa reunião de terça às 14h!',
        reason: 'Confirmar presença na reunião',
      },
      {
        kind: 'reschedule_appointment',
        appointmentId: APPT_1,
        tipo: 'reuniao',
        title: 'Reunião de diagnóstico (remarcada)',
        scheduledAt: '2026-12-14T15:00:00-03:00',
        reason: 'Compromisso está atrasado',
      },
      {
        kind: 'complete_appointment',
        appointmentId: APPT_1,
        reason: 'Já realizado',
      },
      {
        kind: 'schedule_appointment',
        opportunityId: DEAL_B,
        tipo: 'ligacao',
        title: 'Cobrar assinatura da proposta',
        scheduledAt: '2026-12-11T11:00:00-03:00',
        reason: 'Deal em Proposta sem próximo passo agendado',
      },
    ],
  });

  const actions = parseStructuredActionsResponse(
    rawJson,
    { deals: mockDeals, appointments: mockAppointments, stageConfig },
    10,
  );

  const kinds = actions.map((a) => a.kind);
  assert.deepEqual(kinds, [
    'update_deal_value',
    'move_deal_stage',
    'add_deal_note',
    'draft_message',
    'reschedule_appointment',
    'complete_appointment',
    'schedule_appointment',
  ]);

  // Verify hydrated DB fields on draft_message
  const draft = actions.find((a) => a.kind === 'draft_message');
  assert.ok(draft && draft.kind === 'draft_message');
  assert.equal(draft.recipientName, 'Carlos Arbi');
  assert.equal(draft.recipientPhone, '(11) 99999-1234');
  assert.equal(draft.dealName, 'Banco Arbi');

  // Reject loss without evidence in the payload; never invent a reason.
  const lostWithoutReason = parseStructuredActionsResponse(
    JSON.stringify({
      actions: [{ kind: 'move_deal_stage', opportunityId: DEAL_A, targetStage: 'Perdido' }],
    }),
    { deals: mockDeals, appointments: mockAppointments, stageConfig },
    4,
  );
  assert.equal(lostWithoutReason.length, 0);

  const lostWithReason = parseStructuredActionsResponse(
    JSON.stringify({
      actions: [
        {
          kind: 'move_deal_stage',
          opportunityId: DEAL_A,
          targetStage: 'Perdido',
          lostReason: 'Sem orçamento este ano',
        },
      ],
    }),
    { deals: mockDeals, appointments: mockAppointments, stageConfig },
    4,
  );
  assert.equal(lostWithReason.length, 1);
  assert.equal(lostWithReason[0].kind, 'move_deal_stage');
  assert.equal(lostWithReason[0].lostReason, 'Sem orçamento este ano');
});

test('buildActionExtractorMessages produces clean decoupled JSON-only prompt', () => {
  const msgs = buildActionExtractorMessages({
    userQuestion: 'Quais negócios estão sem valor?',
    assistantReply: 'Banco Arbi está sem valor e Hospital Vida está sem compromisso futuro.',
    deals: mockDeals,
    upcomingAppointments: [],
    overdueAppointments: mockAppointments,
    stageConfig,
  });
  assert.equal(msgs.length, 2);
  assert.equal(msgs[0].role, 'system');
  assert.equal(msgs[1].role, 'user');
  assert.ok(msgs[1].content.includes(DEAL_A));
  assert.ok(msgs[1].content.includes(APPT_1));
  assert.match(msgs[0].content, /Inatividade isolada pede validação/);
  assert.match(msgs[1].content, /"temEmail":true/);
  assert.doesNotMatch(msgs[1].content, /carlos@arbi\.com\.br|99999-1234/);
});

test('buildWhatsAppUrl and buildEmailComposeHref format links properly', () => {
  const wa = buildWhatsAppUrl('(11) 99999-1234', 'Olá Carlos!');
  assert.equal(wa, 'https://wa.me/5511999991234?text=Ol%C3%A1%20Carlos!');
  assert.equal(buildWhatsAppUrl('123', 'oi'), null);

  const href = buildEmailComposeHref({
    to: 'carlos@arbi.com.br',
    subject: 'Confirmação de reunião',
    body: 'Oi Carlos, confirmado!',
    opportunityId: DEAL_A,
  });
  assert.ok(href.startsWith('/emails?'));
  const params = new URLSearchParams(href.split('?')[1]);
  assert.equal(params.get('compose'), '1');
  assert.equal(params.get('to'), 'carlos@arbi.com.br');
  assert.equal(params.get('subject'), 'Confirmação de reunião');
  assert.equal(params.get('opportunityId'), DEAL_A);
});
