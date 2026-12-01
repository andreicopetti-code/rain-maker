'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { MOBILE_SHELL_MQ } from '@/lib/nav/breakpoints';

function syncShellAttr(isMobile: boolean) {
  document.documentElement.dataset.shell = isMobile ? 'mobile' : 'desktop';
}

function subscribe(onStoreChange: () => void) {
  const mq = window.matchMedia(MOBILE_SHELL_MQ);
  mq.addEventListener('change', onStoreChange);
  return () => mq.removeEventListener('change', onStoreChange);
}

function getSnapshot() {
  return window.matchMedia(MOBILE_SHELL_MQ).matches;
}

/** SSR: false; o CSS + data-shell do layout cobrem o 1º paint no celular. */
function getServerSnapshot() {
  return false;
}

/**
 * Detecta o shell mobile via matchMedia.
 * Layout crítico usa `html[data-shell]` (script no layout) + `@media`
 * para abrir já no visual mobile — sem flash desktop.
 */
export function useIsMobileShell(): boolean {
  const isMobile = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    syncShellAttr(isMobile);
  }, [isMobile]);

  return isMobile;
}
