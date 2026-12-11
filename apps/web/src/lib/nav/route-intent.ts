const PASSTHROUGH_PREFIXES = ['/login', '/register', '/auth', '/billing', '/precos', '/convite'];

let allowedUntil = 0;
let allowedPathname = '';
let gestureAt = 0;
let prefetchEnabled = true;

export function allowRouteChange(path: string, ms = 20_000, now = Date.now()) {
  gestureAt = now;
  allowedUntil = now + ms;
  allowedPathname = routePathname(path);
}

export function routeChangeIsAllowed(next: string, now = Date.now()) {
  return now < allowedUntil && routePathname(next) === allowedPathname;
}

export function lastGestureAt() {
  return gestureAt;
}

export function disableBackgroundPrefetch() {
  prefetchEnabled = false;
}

export function backgroundPrefetchEnabled() {
  return prefetchEnabled;
}

/** Um arrasto (rolagem) não pode virar clique e trocar de aba. */
export function pointerMovedPastTap(dx: number, dy: number, slop = 14) {
  return dx * dx + dy * dy > slop * slop;
}

export function routePathname(path: string) {
  try {
    const url = new URL(path, 'http://rainmaker.local');
    return url.pathname.replace(/\/$/, '') || '/';
  } catch {
    const query = path.indexOf('?');
    const pathname = (query === -1 ? path : path.slice(0, query)).replace(/\/$/, '') || '/';
    return pathname;
  }
}

function isPassthrough(path: string) {
  const pathname = routePathname(path);
  return PASSTHROUGH_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/**
 * Sem gesto recente, uma troca entre telas do app é desfeita.
 * Login, cobrança e convite seguem — são redirecionamentos de sessão.
 */
export function decideRouteLock(locked: string, next: string, userInitiated: boolean): {
  locked: string;
  revert: string | null;
} {
  if (routePathname(next) === routePathname(locked) && next === locked) {
    return { locked, revert: null };
  }
  if (userInitiated || isPassthrough(next)) {
    return { locked: next, revert: null };
  }
  if (routePathname(next) === routePathname(locked)) {
    return { locked: next, revert: null };
  }
  return { locked, revert: locked };
}

export type FallbackClock = { from: string; next: string };

/** Chegar na aba pedida encerra o plano. Voltar depois não pode reabri-lo. */
export function onFallbackPath(clock: FallbackClock, path: string): FallbackClock | null {
  if (routePathname(path) === routePathname(clock.next)) return null;
  return clock;
}

export function onFallbackTimeout(clock: FallbackClock | null, path: string): string | null {
  if (!clock) return null;
  if (routePathname(path) === routePathname(clock.next)) return null;
  if (routePathname(path) === routePathname(clock.from)) return clock.next;
  return null;
}
