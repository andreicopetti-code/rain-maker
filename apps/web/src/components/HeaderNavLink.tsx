'use client';

import Link, { useLinkStatus } from 'next/link';
import type { CSSProperties, MouseEvent, ReactNode } from 'react';
import { armNavFallback } from '@/lib/nav/nav-fallback';

function NavPendingMark() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <>
      <span className="btn-nav-pending-mark" aria-hidden />
      <span className="sr-only" role="status">Carregando tela…</span>
    </>
  );
}

type HeaderNavLinkProps = {
  href: string;
  active: boolean;
  ariaLabel: string;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  onNavigate?: () => void;
};

export function HeaderNavLink({
  href,
  active,
  ariaLabel,
  children,
  className,
  style,
  onNavigate,
}: HeaderNavLinkProps) {
  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    armNavFallback(href);
  }

  return (
    <Link
      href={href}
      prefetch={false}
      onClick={onClick}
      onNavigate={onNavigate}
      aria-label={ariaLabel}
      aria-current={active ? 'page' : undefined}
      className={`btn-nav${active ? ' active' : ''}${className ? ` ${className}` : ''}`}
      style={style}
    >
      {children}
      <NavPendingMark />
    </Link>
  );
}
