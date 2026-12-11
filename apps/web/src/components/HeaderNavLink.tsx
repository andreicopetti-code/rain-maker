'use client';

import Link, { useLinkStatus } from 'next/link';
import type { CSSProperties, MouseEvent, ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { usePageCache } from '@/components/AppPageCache';

function NavPendingMark({ suppress }: { suppress: boolean }) {
  const { pending } = useLinkStatus();
  if (suppress || !pending) return null;
  return <span className="btn-nav-pending-mark" aria-hidden />;
}

type HeaderNavLinkProps = {
  href: string;
  active: boolean;
  ariaLabel: string;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
};

export function HeaderNavLink({
  href,
  active,
  ariaLabel,
  children,
  className,
  style,
}: HeaderNavLinkProps) {
  const { showCached, instantFromCache, hasCached } = usePageCache();

  function onClick(e: MouseEvent<HTMLAnchorElement>) {
    // Modificadores = nova aba/janela — deixa o Link nativo.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }

    let hit = false;
    flushSync(() => {
      hit = showCached(href);
    });

    // Pane já montado: troca visual já pintou — NÃO dispare soft nav/RSC.
    // pushState só alinha a URL; árvore React permanece congelada.
    if (hit || hasCached(href)) {
      e.preventDefault();
      if (typeof window !== 'undefined' && window.location.pathname !== href) {
        window.history.pushState({ rmTab: href }, '', href);
      }
    }
  }

  return (
    <Link
      href={href}
      prefetch={false}
      onClick={onClick}
      aria-label={ariaLabel}
      aria-current={active ? 'page' : undefined}
      className={`btn-nav${active ? ' active' : ''}${className ? ` ${className}` : ''}`}
      style={style}
    >
      {children}
      <NavPendingMark suppress={instantFromCache || hasCached(href)} />
    </Link>
  );
}
