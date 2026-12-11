'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { installNavFallbackWatch } from '@/lib/nav/nav-fallback';
import {
  allowRouteChange,
  decideRouteLock,
  disableBackgroundPrefetch,
  lastGestureAt,
  routeChangeIsAllowed,
} from '@/lib/nav/route-intent';

/**
 * Segura a aba atual quando a URL muda sem clique, tecla ou voltar/avançar.
 * O pré-carregamento continua; se uma resposta dele publicar outra tela, ela é desfeita.
 */
export function RouteLock() {
  const pathname = usePathname();
  const router = useRouter();
  const locked = useRef('');
  const revertingTo = useRef<string | null>(null);

  useEffect(() => {
    const allowFromClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest('a[href]');
      if (!anchor) return;
      const href = anchor.getAttribute('href');
      if (!href || href.startsWith('#')) return;
      allowRouteChange(href);
    };
    const allowFromKey = (event: KeyboardEvent) => {
      if (event.key !== 'Enter') return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest('a[href]');
      if (!anchor) return;
      const href = anchor.getAttribute('href');
      if (!href || href.startsWith('#')) return;
      allowRouteChange(href);
    };
    const allowFromHistory = () => {
      allowRouteChange(window.location.pathname + window.location.search, 2_000);
    };

    window.addEventListener('click', allowFromClick, true);
    window.addEventListener('keydown', allowFromKey, true);
    window.addEventListener('popstate', allowFromHistory);
    const watch = window.setTimeout(installNavFallbackWatch, 0);

    return () => {
      window.clearTimeout(watch);
      window.removeEventListener('click', allowFromClick, true);
      window.removeEventListener('keydown', allowFromKey, true);
      window.removeEventListener('popstate', allowFromHistory);
    };
  }, []);

  useEffect(() => {
    const next = window.location.pathname + window.location.search;
    if (!locked.current) {
      locked.current = next;
      return;
    }

    const decision = decideRouteLock(
      locked.current,
      next,
      routeChangeIsAllowed(next) || revertingTo.current === next,
    );
    if (!decision.revert) {
      revertingTo.current = null;
      locked.current = decision.locked;
      return;
    }

    const gesture = lastGestureAt();
    const correction = window.setTimeout(() => {
      const now = window.location.pathname + window.location.search;
      const still = decideRouteLock(
        locked.current,
        now,
        routeChangeIsAllowed(now) || revertingTo.current === now,
      );
      if (!still.revert) {
        locked.current = still.locked;
        return;
      }
      if (lastGestureAt() > gesture && routeChangeIsAllowed(now)) return;
      const revert = still.revert;
      revertingTo.current = revert;
      locked.current = still.locked;
      disableBackgroundPrefetch();
      router.replace(revert);
      window.setTimeout(() => {
        const landed = window.location.pathname + window.location.search;
        if (landed === revert || routeChangeIsAllowed(landed)) return;
        window.location.replace(revert);
      }, 800);
    }, 200);

    return () => window.clearTimeout(correction);
  }, [pathname, router]);

  return null;
}
