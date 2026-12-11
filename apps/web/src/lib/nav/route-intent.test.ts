import assert from 'node:assert/strict';
import test from 'node:test';
import {
  allowRouteChange,
  decideRouteLock,
  onFallbackPath,
  onFallbackTimeout,
  pointerMovedPastTap,
  routeChangeIsAllowed,
  type FallbackClock,
} from './route-intent.ts';

test('voltar para a aba anterior não dispara o carregamento forçado', () => {
  let clock: FallbackClock | null = { from: '/funil', next: '/dashboard' };
  clock = onFallbackPath(clock, '/dashboard');
  assert.equal(clock, null);
  assert.equal(onFallbackTimeout(clock, '/funil'), null);
});

test('clique que não sai da aba ainda abre a tela pedida', () => {
  const clock: FallbackClock = { from: '/funil?deal=1', next: '/agenda' };
  assert.equal(onFallbackPath(clock, '/funil?deal=1'), clock);
  assert.equal(onFallbackTimeout(clock, '/funil?deal=1'), '/agenda');
});

test('uma terceira aba não recebe o carregamento do clique antigo', () => {
  const clock: FallbackClock = { from: '/funil', next: '/dashboard' };
  assert.equal(onFallbackPath(clock, '/emails'), clock);
  assert.equal(onFallbackTimeout(clock, '/emails'), null);
});

test('troca de aba sem gesto volta para a rota atual', () => {
  assert.deepEqual(decideRouteLock('/funil', '/agenda', false), {
    locked: '/funil',
    revert: '/funil',
  });
  assert.deepEqual(decideRouteLock('/funil?deal=9', '/ceo', false), {
    locked: '/funil?deal=9',
    revert: '/funil?deal=9',
  });
});

test('o gesto autoriza só a aba pedida', () => {
  allowRouteChange('/agenda', 5_000, 1_000);
  assert.equal(routeChangeIsAllowed('/agenda', 1_100), true);
  assert.equal(routeChangeIsAllowed('/agenda?x=1', 1_100), true);
  assert.equal(routeChangeIsAllowed('/emails', 1_100), false);
  assert.equal(routeChangeIsAllowed('/agenda', 7_000), false);
});

test('rolar o dedo não conta como toque', () => {
  assert.equal(pointerMovedPastTap(2, 3), false);
  assert.equal(pointerMovedPastTap(0, 14), false);
  assert.equal(pointerMovedPastTap(10, 10), true);
  assert.equal(pointerMovedPastTap(0, 15), true);
});

test('clique e redirecionamento de sessão seguem para a nova rota', () => {
  assert.deepEqual(decideRouteLock('/funil', '/agenda', true), {
    locked: '/agenda',
    revert: null,
  });
  assert.deepEqual(decideRouteLock('/dashboard', '/billing', false), {
    locked: '/billing',
    revert: null,
  });
  assert.deepEqual(decideRouteLock('/emails', '/login?redirect=/emails', false), {
    locked: '/login?redirect=/emails',
    revert: null,
  });
});
