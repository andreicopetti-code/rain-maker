'use client';

import { useEffect } from 'react';

/**
 * Mantém `--app-shell-height` alinhado ao visualViewport.
 * No Android/PWA, 100dvh às vezes fica maior que a área visível e a tab bar
 * some “para baixo” (só volta ao reabrir o app).
 */
export function useMobileShellHeight() {
  useEffect(() => {
    const root = document.documentElement;

    function sync() {
      const vv = window.visualViewport;
      const height = Math.round(vv?.height ?? window.innerHeight);
      if (height > 0) {
        root.style.setProperty('--app-shell-height', `${height}px`);
      }
      // Compensa offset do visualViewport (barra de URL / teclado no Chrome Android).
      const top = Math.round(vv?.offsetTop ?? 0);
      root.style.setProperty('--app-shell-top', `${top}px`);
    }

    sync();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', sync);
    vv?.addEventListener('scroll', sync);
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pageshow', sync);

    return () => {
      vv?.removeEventListener('resize', sync);
      vv?.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('pageshow', sync);
    };
  }, []);
}
