'use client';

import Link, { useLinkStatus } from 'next/link';
import type { CSSProperties, ReactNode } from 'react';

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
  return (
    <Link
      href={href}
      // Só o Funil é pedido antes. As outras abas não carregam em paralelo,
      // para uma resposta antiga não substituir a tela que o clique abriu.
      prefetch={href === '/funil'}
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
