'use client';

import { useEffect } from 'react';
import { registerRainMakerServiceWorker } from '@/lib/pwa/register-sw';

/** Monta o registro do SW uma vez no shell. */
export function ServiceWorkerRegister() {
  useEffect(() => {
    registerRainMakerServiceWorker();
  }, []);

  return null;
}
