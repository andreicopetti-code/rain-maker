'use client';

import { useEffect, useId, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { usePageCache } from '@/components/AppPageCache';
import { HeaderNavLink } from '@/components/HeaderNavLink';
import { InstallAppMoreButton } from '@/components/mobile/InstallAppPrompt';
import { IconMoon, IconSun, moreItemIcon } from '@/components/mobile/nav-icons';
import { useTheme } from '@/components/ThemeProvider';
import { MOBILE_MORE_ITEMS } from '@/lib/nav/mobile-nav';
import { lockBodyScroll } from '@/lib/ui/body-scroll-lock';

type Props = {
  open: boolean;
  onClose: () => void;
  unreadEmails: number;
};

export function MobileMoreSheet({ open, onClose, unreadEmails }: Props) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const openNavRef = useRef<{ pathname: string; activeNavKey: string | null } | null>(null);
  const pathname = usePathname();
  const { activeNavKey } = usePageCache();
  const { theme, toggleTheme } = useTheme();
  const nav = activeNavKey ?? pathname;

  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) {
      openNavRef.current = null;
      return;
    }

    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onCloseRef.current();
    }
    document.addEventListener('keydown', onKey);
    const unlock = lockBodyScroll();
    panelRef.current?.querySelector<HTMLElement>('a, button')?.focus();

    return () => {
      document.removeEventListener('keydown', onKey);
      unlock();
    };
  }, [open]);

  // Fecha só quando a rota visual muda *enquanto* o sheet está aberto
  // (toque em item do Mais / troca de aba). Não reage a identidade de onClose
  // nem a re-renders do keep-alive (#26/#27) / unreadEmails.
  useEffect(() => {
    if (!open) {
      openNavRef.current = null;
      return;
    }

    const key = activeNavKey ?? null;
    if (!openNavRef.current) {
      openNavRef.current = { pathname, activeNavKey: key };
      return;
    }

    if (
      openNavRef.current.pathname !== pathname ||
      openNavRef.current.activeNavKey !== key
    ) {
      onCloseRef.current();
    }
  }, [pathname, activeNavKey, open]);

  if (!open) return null;

  return (
    <div className="mobile-more-root" role="presentation">
      <button
        type="button"
        className="mobile-more-backdrop"
        aria-label="Fechar menu"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        className="mobile-more-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="mobile-more-handle" aria-hidden />
        <div className="mobile-more-header">
          <h2 id={titleId} className="mobile-more-title">
            Mais
          </h2>
          <button type="button" className="mobile-more-close" onClick={onClose}>
            Fechar
          </button>
        </div>

        <nav className="mobile-more-nav" aria-label="Mais módulos">
          {MOBILE_MORE_ITEMS.map((item) => {
            const active = nav === item.href || nav.startsWith(`${item.href}/`);
            return (
              <HeaderNavLink
                key={item.href}
                href={item.href}
                active={active}
                ariaLabel={item.ariaLabel}
                className="mobile-more-link"
              >
                <span className="mobile-more-link-icon">{moreItemIcon(item.href, 20)}</span>
                <span className="mobile-more-link-label">{item.label}</span>
                {item.badgeKey === 'emails' && unreadEmails > 0 ? (
                  <span className="mobile-more-badge">
                    {unreadEmails > 99 ? '99+' : unreadEmails}
                  </span>
                ) : null}
              </HeaderNavLink>
            );
          })}
        </nav>

        <div className="mobile-more-footer">
          <InstallAppMoreButton onCloseMais={onClose} />
          <button
            type="button"
            className="mobile-more-theme"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'}
          >
            {theme === 'dark' ? <IconSun size={18} /> : <IconMoon size={18} />}
            <span>{theme === 'dark' ? 'Modo claro' : 'Modo escuro'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
