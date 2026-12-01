'use client';

import { useEffect, useState } from 'react';
import { MOBILE_SHELL_MQ } from '@/lib/nav/breakpoints';

/**
 * Detecta o shell mobile via matchMedia.
 * Default `false` no SSR/primeiro paint — o layout crítico usa CSS `@media`
 * para evitar flash; use o hook só para comportamento JS.
 */
export function useIsMobileShell(): boolean {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_SHELL_MQ);
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  return isMobile;
}
