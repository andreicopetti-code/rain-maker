/** Registra o SW mínimo (assets + offline). No-op em SSR e sem suporte. */
export function registerRainMakerServiceWorker(): void {
  if (typeof window === 'undefined') return;
  if (!('serviceWorker' in navigator)) return;
  // Em desenvolvimento o HMR do Next conflita com SW; só produção/preview.
  if (process.env.NODE_ENV !== 'production') return;

  const register = () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      /* ignore register failures (private mode, blocked, etc.) */
    });
  };

  if (document.readyState === 'complete') {
    register();
  } else {
    window.addEventListener('load', register, { once: true });
  }
}
