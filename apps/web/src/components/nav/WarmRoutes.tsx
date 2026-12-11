'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { PrefetchKind } from 'next/dist/client/components/router-reducer/router-reducer-types';
import { MAIN_NAV_HREFS } from '@/lib/nav/main-nav';

const PUBLIC_PREFIXES = ['/login', '/register', '/auth', '/precos', '/convite'];

function isPublic(pathname: string): boolean {
  if (pathname === '/') return true;
  return PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

/**
 * Depois da primeira pintura, pede o payload completo das outras abas,
 * uma por vez. O clique seguinte sai do cache do roteador.
 */
export function WarmRoutes() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!pathname || isPublic(pathname)) return;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (connection?.saveData) return;

    const targets = MAIN_NAV_HREFS.filter(
      (href) => pathname !== href && !pathname.startsWith(`${href}/`),
    );
    let cancelled = false;
    let timer = 0;
    let index = 0;

    const step = () => {
      if (cancelled) return;
      const href = targets[index];
      index += 1;
      if (!href) return;
      router.prefetch(href, { kind: PrefetchKind.FULL });
      timer = window.setTimeout(step, 350);
    };

    timer = window.setTimeout(step, 500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pathname, router]);

  return null;
}
