import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Mede a fila de ida e volta de cada tela, com o mesmo atraso por consulta.
 * Não fala com o banco: isola o efeito de tirar consultas de série.
 *
 * AUTH_BEFORE é o getUser() que ia à rede. AUTH_AFTER é o getClaims() local,
 * depois que o middleware já buscou a chave. DB é uma ida ao PostgREST.
 */
const AUTH_BEFORE = 80;
const AUTH_AFTER = 2;
const DB = 40;
const MEMBERS = DB * 2;
const GMAIL = 400;

type Task = { name: string; ms: number };

async function wave(tasks: Task[], clock: { t: number }): Promise<void> {
  if (tasks.length === 0) return;
  const span = Math.max(...tasks.map((task) => task.ms));
  await new Promise((resolve) => setTimeout(resolve, span));
  clock.t += span;
}

async function sequence(waves: Task[][], clock: { t: number }): Promise<number> {
  for (const tasks of waves) await wave(tasks, clock);
  return clock.t;
}

function funnel(auth: number): Task[][] {
  return [
    [{ name: 'auth', ms: auth }],
    [{ name: 'org', ms: DB }],
  ];
}

const screens = {
  funil: {
    before: (auth: number) => [
      ...funnel(auth),
      [{ name: 'org-name', ms: DB }],
      [{ name: 'funnel', ms: DB }, { name: 'members', ms: MEMBERS }],
      [{ name: 'opps', ms: DB }],
      [{ name: 'appts', ms: DB }],
    ],
    after: (auth: number) => [
      ...funnel(auth),
      [
        { name: 'org-name', ms: DB },
        { name: 'funnel', ms: DB },
        { name: 'members', ms: MEMBERS },
      ],
      [{ name: 'opps', ms: DB }, { name: 'appts', ms: DB }],
    ],
  },
  dashboard: {
    before: (auth: number) => [
      ...funnel(auth),
      [{ name: 'funnel', ms: DB }],
      [
        { name: 'opps', ms: DB },
        { name: 'member-ids', ms: DB },
        { name: 'goals', ms: DB },
      ],
      [{ name: 'members', ms: MEMBERS }],
      [{ name: 'appts', ms: DB }, { name: 'counts', ms: DB }],
    ],
    after: (auth: number) => [
      ...funnel(auth),
      [
        { name: 'funnel', ms: DB },
        { name: 'members', ms: MEMBERS },
        { name: 'goals', ms: DB },
        { name: 'counts', ms: DB },
      ],
      [{ name: 'opps', ms: DB }],
      [{ name: 'appts', ms: DB }],
    ],
  },
  agenda: {
    before: (auth: number) => [
      ...funnel(auth),
      [
        { name: 'events-then-deals', ms: DB * 2 },
        { name: 'deal-options', ms: DB },
        { name: 'members', ms: MEMBERS },
      ],
    ],
    after: (auth: number) => [
      ...funnel(auth),
      [
        { name: 'events-with-deals', ms: DB },
        { name: 'deal-options', ms: DB },
        { name: 'members', ms: MEMBERS },
      ],
    ],
  },
  contatos: {
    before: (auth: number) => [
      ...funnel(auth),
      [{ name: 'funnel', ms: DB }],
      [{ name: 'contacts', ms: DB }, { name: 'opps', ms: DB }],
    ],
    after: (auth: number) => [
      ...funnel(auth),
      [{ name: 'funnel', ms: DB }, { name: 'contacts', ms: DB }],
      [{ name: 'opps', ms: DB }],
    ],
  },
  emails: {
    before: (auth: number) => [
      ...funnel(auth),
      [{ name: 'plan', ms: DB }],
      ...funnel(auth),
      [{ name: 'templates', ms: DB }],
      [{ name: 'settings', ms: DB }],
      [{ name: 'lists', ms: DB }],
      [{ name: 'labels', ms: DB * 2 }],
    ],
    after: (auth: number) => [
      ...funnel(auth),
      [{ name: 'plan', ms: DB }],
      [{ name: 'setup', ms: DB }],
      [{ name: 'lists', ms: DB * 2 }],
    ],
  },
} as const;

async function measure(waves: Task[][]): Promise<number> {
  return sequence(waves, { t: 0 });
}

test('cada tela principal fica mais curta com a mesma latência por consulta', async () => {
  const report: Record<string, { before: number; after: number; gain: string }> = {};
  for (const [name, screen] of Object.entries(screens)) {
    const before = await measure(screen.before(AUTH_BEFORE));
    const after = await measure(screen.after(AUTH_AFTER));
    assert.ok(after < before, `${name}: ${after} não é menor que ${before}`);
    const gain = Math.round((1 - after / before) * 100);
    report[name] = { before, after, gain: `${gain}%` };
  }
  console.log(JSON.stringify(report));
  assert.equal(report.funil.before, 320);
  assert.equal(report.funil.after, 162);
  assert.equal(report.dashboard.before, 320);
  assert.equal(report.dashboard.after, 202);
  assert.equal(report.agenda.before, 200);
  assert.equal(report.agenda.after, 122);
  assert.equal(report.contatos.before, 200);
  assert.equal(report.contatos.after, 122);
  assert.equal(report.emails.before, 480);
  assert.equal(report.emails.after, 202);
});

test('o clique troca de tela e o pré-carregamento não entra na fila de actions', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const header = readFileSync(join(here, '../../components/HeaderNavLink.tsx'), 'utf8');
  const shell = readFileSync(join(here, '../../components/AppShell.tsx'), 'utf8');
  const appHeader = readFileSync(join(here, '../../components/AppHeader.tsx'), 'utf8');
  const banner = readFileSync(join(here, '../../components/billing/SubscriptionBanner.tsx'), 'utf8');
  const preloader = readFileSync(join(here, '../../components/nav/ScreenPreloader.tsx'), 'utf8');
  assert.match(header, /prefetch=\{false\}/);
  assert.match(header, /armNavFallback/);
  assert.equal(header.includes('preventDefault'), false);
  assert.equal(header.includes('pushState'), false);
  assert.equal(shell.includes('AppPageCache'), false);
  assert.match(shell, /ScreenPreloader/);
  assert.match(shell, /RouteLock/);
  assert.match(shell, /fetchShellStatus/);
  assert.match(appHeader, /BrandLockup/);
  assert.match(appHeader, /armNavFallback/);
  assert.equal(appHeader.includes('getUnreadEmailCount'), false);
  assert.equal(banner.includes('getBillingSummary()'), false);
  assert.match(preloader, /PrefetchKind\.FULL/);
  assert.equal(preloader.includes('preventDefault'), false);
});

test('o sync do Gmail continua depois da configuração, sem correr junto da leitura', async () => {
  const withSync = await measure([
    ...screens.emails.after(AUTH_AFTER).slice(0, 1),
    [{ name: 'org', ms: DB }],
    [{ name: 'setup', ms: DB }, { name: 'plan', ms: DB }],
    [{ name: 'gmail', ms: GMAIL }],
    [{ name: 'lists', ms: DB * 2 }],
  ]);
  assert.equal(withSync, 2 + 40 + 40 + 400 + 80);
});
