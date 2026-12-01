'use client';

import { useLayoutEffect, useState } from 'react';
import { MOBILE_SHELL_MQ } from '@/lib/nav/breakpoints';

function syncShellAttr(isMobile: boolean) {
  document.documentElement.dataset.shell = isMobile ? 'mobile' : 'desktop';
}

/**
 * Detecta o shell mobile via matchMedia.
 * O layout crítico também usa `html[data-shell="mobile"]` (script no layout)
 * e CSS `@media` para evitar flash.
 */
export function useIsMobileShell(): boolean {
  // Sempre `false` no SSR/1º paint para bater com o HTML do servidor.
  // O script do layout já seta `data-shell` antes do paint; o efeito alinha o React.
  const [isMobile, setIsMobile] = useState(false);

  useLayoutEffect(() => {
    const mq = window.matchMedia(MOBILE_SHELL_MQ);
    const sync = () => {
      const next = mq.matches;
      setIsMobile(next);
      syncShellAttr(next);
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  return isMobile;
}
