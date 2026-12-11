import { onFallbackPath, onFallbackTimeout, type FallbackClock } from '@/lib/nav/route-intent';

const FALLBACK_MS = 6_000;

let clock: FallbackClock | null = null;
let timer = 0;
let watching = false;

function currentPath() {
  return window.location.pathname + window.location.search;
}

function syncFallback() {
  if (!clock) return;
  const next = onFallbackPath(clock, currentPath());
  if (next) return;
  window.clearTimeout(timer);
  clock = null;
}

/** Observa a URL depois que o Next já instalou o próprio pushState. */
export function installNavFallbackWatch() {
  if (watching || typeof window === 'undefined') return;
  watching = true;
  const push = history.pushState.bind(history);
  const replace = history.replaceState.bind(history);
  history.pushState = (data: unknown, unused: string, url?: string | URL | null) => {
    push(data, unused, url);
    syncFallback();
  };
  history.replaceState = (data: unknown, unused: string, url?: string | URL | null) => {
    replace(data, unused, url);
    syncFallback();
  };
  window.addEventListener('popstate', syncFallback);
}

/**
 * Se o clique não trocar a rota, abre a tela por carregamento completo.
 * Assim que a aba pedida abre, o plano morre — voltar para a anterior
 * não dispara outra troca segundos depois.
 */
export function armNavFallback(href: string) {
  if (typeof window === 'undefined') return;
  installNavFallbackWatch();

  let target: URL;
  try {
    target = new URL(href, window.location.origin);
  } catch {
    return;
  }
  if (target.origin !== window.location.origin) return;

  const from = currentPath();
  const next = target.pathname + target.search;
  if (from === next) return;

  window.clearTimeout(timer);
  clock = { from, next };
  timer = window.setTimeout(() => {
    const pending = clock;
    clock = null;
    const assign = onFallbackTimeout(pending, currentPath());
    if (assign) window.location.assign(assign);
  }, FALLBACK_MS);
}
