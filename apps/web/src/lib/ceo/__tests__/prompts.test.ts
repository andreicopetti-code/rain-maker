import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildBriefingPrompt,
  buildChallengePrompt,
  buildDealsParados,
  buildFunnelContext,
  buildSystemPrompt,
  calcHealthScore,
  classifyDeals,
  type AgendaEvent,
  type ChipFocus,
  type OppRow,
} from '@/lib/ceo/context';
import { parseChallengeContent } from '@/lib/ceo/challenge';
import { parseStageConfig } from '@/lib/funnel/stage-config';

const stages = parseStageConfig(null);
const deadline = 'até sexta-feira, 18h';
const recent = new Date().toISOString();
const past = new Date(Date.now() - 70 * 86_400_000).toISOString();
const future = new Date(Date.now() + 2 * 86_400_000).toISOString();

function deal(number: number, title: string, extra: Partial<OppRow> = {}): OppRow {
  return {
    id: `c1000000-0000-4000-8000-${String(number).padStart(12, '0')}`,
    title,
    stage: stages[0].id,
    value: null,
    probability: null,
    description: null,
    custom_fields: null,
    updated_at: recent,
    ...extra,
  };
}

function args(opps: OppRow[]) {
  const context = buildFunnelContext(opps, stages);
  return [
    opps, context, buildDealsParados(opps, stages), classifyDeals(opps, stages),
    calcHealthScore(opps, context, stages), stages,
  ] as const;
}

function chat(opps: OppRow[], focus: ChipFocus, opts: {
  upcoming?: AgendaEvent[];
  overdue?: AgendaEvent[];
  question?: string;
} = {}) {
  return buildSystemPrompt(
    ...args(opps), opts.upcoming, opts.overdue?.length, focus, null, opts.overdue, opts.question,
  );
}

test('all chip and quick-start prompts supply a distinct decision rule', () => {
  const checks: [ChipFocus, RegExp][] = [
    ['fechar', /sinais concretos de fechamento/],
    ['risco', /Só fale em causa quando estiver registrada/],
    ['parados', /não confunda falta de atualização/i],
    ['descartar', /evidência explícita de encerramento/],
    ['visao', /não interprete a conversão como desempenho ruim/],
    ['movimentos', /próximos 14 dias/],
    ['concentracao', /participação calculada/],
    ['perdas', /última atualização não é data de perda/],
    ['meta', /não há meta mensal configurada/],
    ['sem-valor', /pergunta comercial para qualificar o valor/],
    ['sem-agenda', /sem afirmar que o horário foi aceito/],
    ['agenda-atrasada', /Só recomende concluir se a realização estiver confirmada/],
    ['agenda-futura', /não invente tema, local ou acordo/],
    ['velocidade', /não como tempo na etapa/],
    ['conversao', /ganhos entre negócios decididos/],
  ];
  for (const [focus, rule] of checks) {
    assert.match(chat([], focus), rule, String(focus));
  }
});

test('discard analysis includes the candidates shown by the UI and keeps their real appointments', () => {
  const candidate = deal(1, 'Companhia Aurora', { updated_at: past, next_appointment: future });
  const flaggedForRisk = deal(2, 'Companhia Lua', { updated_at: past });
  const prompt = chat([candidate, flaggedForRisk], 'descartar');
  assert.ok(prompt.includes(`id=${candidate.id}`));
  assert.ok(!prompt.includes(flaggedForRisk.id));
  assert.match(prompt, /Próx: compromisso/);
  assert.match(prompt, /Inatividade, falta de valor ou classificação sozinhas não são motivo de perda/);
});

test('concentration uses the actual registered numerator and coverage', () => {
  const deals = [
    deal(1, 'Primeiro', { value: 5000 }),
    deal(2, 'Segundo', { value: 4000 }),
    deal(3, 'Terceiro', { value: 1000 }),
    deal(4, 'Sem valor'),
  ];
  const prompt = chat(deals, 'concentracao');
  assert.match(prompt, /90% do valor aberto cadastrado/);
  assert.match(prompt, /3 de 4 negócios não encerrados com valor/);
  assert.match(chat([deals[3]], 'concentracao'), /não mensurável/);
});

test('open chat includes named deals beyond the sample and discloses the sample limit', () => {
  const named = deal(31, 'Holding Ônix');
  const deals = Array.from({ length: 30 }, (_, i) => deal(i, `Empresa ${i}`, { value: 100 }));
  const prompt = chat([...deals, named], null, { question: 'O que fazer com Holding Onix?' });
  assert.match(prompt, /Amostra de 24 de 31 negócios/);
  assert.ok(prompt.includes(`id=${named.id}`));
  assert.doesNotMatch(prompt, /id=c1000000-0000-4000-8000-000000000029/);
});

test('briefing of an empty portfolio does not force any deals, conversion or appointments', () => {
  const prompt = buildBriefingPrompt(...args([]));
  assert.match(prompt, /sem completar a lista artificialmente/);
  assert.match(prompt, /Conversão: sem negócios decididos/);
  assert.match(prompt, /Nenhum candidato em etapa avançada/);
  assert.match(prompt, /Nenhum compromisso futuro agendado para hoje/);
  assert.doesNotMatch(prompt, /[Ee]xatamente 3 negócios|NUNCA escreva/);
});

test('challenge preserves the format expected by the persisted card and handles no eligible deals', () => {
  const prompt = buildChallengePrompt(...args([]), [], 0, deadline);
  assert.match(prompt, /prospecção sem inventar empresas/);
  const output = prompt.slice(prompt.indexOf('🏆 DESAFIO')).trim()
    .replace('[verbo no infinitivo e objetivo, até 10 palavras]', 'Enviar três convites')
    .replace('[número e unidade verificável]', '3 convites registrados')
    .replace('[uma ação no imperativo e o dado que justifica a escolha, até 2 frases]', 'Envie convites a três contatos novos, pois a carteira está vazia.');
  const result = parseChallengeContent(output);
  assert.equal(result?.deadline, deadline);
  assert.equal(result?.metric, '3 convites registrados');
  assert.equal(result?.summary, 'Enviar três convites');
});
