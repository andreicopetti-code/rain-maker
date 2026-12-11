'use client';

import { useCallback, useEffect, useState, useTransition } from 'react';
import { usePathname } from 'next/navigation';
import { getUnreadEmailCount } from '@/app/emails/actions';
import { HeaderNavLink } from '@/components/HeaderNavLink';
import { MobileMoreSheet } from '@/components/mobile/MobileMoreSheet';
import { IconMore, primaryTabIcon } from '@/components/mobile/nav-icons';
import {
  isMobileMoreRoute,
  MOBILE_PRIMARY_TABS,
} from '@/lib/nav/mobile-nav';

export function MobileTabBar() {
  const nav = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const [unreadEmails, setUnreadEmails] = useState(0);
  const [, startTransition] = useTransition();
  const moreActive = isMobileMoreRoute(nav) || moreOpen;
  const closeMore = useCallback(() => setMoreOpen(false), []);

  // Só no mount (e ao abrir “Mais”) — não a cada troca de aba.
  useEffect(() => {
    let cancelled = false;
    startTransition(async () => {
      try {
        const count = await getUnreadEmailCount();
        if (!cancelled) setUnreadEmails(count);
      } catch {
        /* ignore */
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <nav className="mobile-tab-bar" aria-label="Navegação mobile" data-testid="mobile-tab-bar">
        {MOBILE_PRIMARY_TABS.map((tab) => {
          const active = nav === tab.href || nav.startsWith(`${tab.href}/`);
          return (
            <HeaderNavLink
              key={tab.href}
              href={tab.href}
              active={active}
              ariaLabel={tab.ariaLabel}
              className={`mobile-tab${tab.href === '/ceo' ? ' mobile-tab--ceo' : ''}`}
            >
              <span className="mobile-tab-icon">{primaryTabIcon(tab.href)}</span>
              <span className="mobile-tab-label">{tab.label}</span>
            </HeaderNavLink>
          );
        })}

        <button
          type="button"
          className={`mobile-tab mobile-tab-more${moreActive ? ' active' : ''}`}
          aria-label="Mais"
          aria-expanded={moreOpen}
          aria-haspopup="dialog"
          onClick={() => {
            setMoreOpen(true);
            startTransition(async () => {
              try {
                const count = await getUnreadEmailCount();
                setUnreadEmails(count);
              } catch {
                /* ignore */
              }
            });
          }}
        >
          <span className="mobile-tab-icon">
            <IconMore />
            {unreadEmails > 0 ? (
              <span className="mobile-tab-badge" aria-hidden>
                {unreadEmails > 99 ? '99+' : unreadEmails}
              </span>
            ) : null}
          </span>
          <span className="mobile-tab-label">Mais</span>
        </button>
      </nav>

      <MobileMoreSheet
        open={moreOpen}
        onClose={closeMore}
        unreadEmails={unreadEmails}
      />
    </>
  );
}
