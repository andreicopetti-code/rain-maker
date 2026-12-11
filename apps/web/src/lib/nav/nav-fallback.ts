const FALLBACK_MS = 6_000;

/** Se o clique não trocar a rota, abre a tela por carregamento completo. */
export function armNavFallback(href: string) {
  if (typeof window === 'undefined') return;
  let target: URL;
  try {
    target = new URL(href, window.location.origin);
  } catch {
    return;
  }
  if (target.origin !== window.location.origin) return;

  const from = window.location.pathname + window.location.search;
  const next = target.pathname + target.search;
  if (from === next) return;

  window.setTimeout(() => {
    const now = window.location.pathname + window.location.search;
    if (now === from) window.location.assign(next);
  }, FALLBACK_MS);
}
