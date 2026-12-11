'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { PrefetchKind } from 'next/dist/client/components/router-reducer/router-reducer-types';
import { MAIN_NAV_HREFS } from '@/lib/nav/main-nav';
import { backgroundPrefetchEnabled } from '@/lib/nav/route-intent';

const GAP_MS = 600;
const QUIET_AFTER_SAVE_MS = 1200;
const PAUSE_AFTER_CLICK_MS = 2000;

function hasHeader(input: RequestInfo | URL, init: RequestInit | undefined, name: string): boolean {
  if (init?.headers && new Headers(init.headers).has(name)) return true;
  return input instanceof Request && input.headers.has(name);
}

/**
 * Pede o payload inteiro de cada aba, uma por vez, para o cache do roteador.
 * O clique não é interceptado. Uma gravação apaga esse cache; a passagem
 * recomeça só depois que a atualização termina, já com o dado novo.
 */
export function ScreenPreloader() {
  const router = useRouter();

  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (connection?.saveData) return;

    let cancelled = false;
    let timer = 0;
    let index = 0;
    let pauseUntil = 0;
    let waitingToRewarm = false;
    const originalFetch = window.fetch.bind(window);

    const arm = (delay: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(step, delay);
    };

    const step = () => {
      if (cancelled || !backgroundPrefetchEnabled()) return;
      if (waitingToRewarm || index >= MAIN_NAV_HREFS.length) return;
      if (document.hidden || Date.now() < pauseUntil) {
        arm(400);
        return;
      }

      const href = MAIN_NAV_HREFS[index];
      index += 1;
      const path = window.location.pathname;
      if (path === href || path.startsWith(`${href}/`)) {
        arm(0);
        return;
      }

      router.prefetch(href, { kind: PrefetchKind.FULL });
      arm(GAP_MS);
    };

    const armQuietRewarm = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (cancelled || !waitingToRewarm) return;
        waitingToRewarm = false;
        index = 0;
        step();
      }, QUIET_AFTER_SAVE_MS);
    };

    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await originalFetch(input, init);
      if (cancelled) return response;
      if (hasHeader(input, init, 'next-action')) {
        waitingToRewarm = true;
        armQuietRewarm();
      } else if (waitingToRewarm && hasHeader(input, init, 'rsc')) {
        armQuietRewarm();
      }
      return response;
    };

    const onPointerDown = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element) || !target.closest('a[href]')) return;
      pauseUntil = Date.now() + PAUSE_AFTER_CLICK_MS;
    };

    window.addEventListener('pointerdown', onPointerDown, true);
    arm(1000);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.fetch = originalFetch;
    };
  }, [router]);

  return null;
}
