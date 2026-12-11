'use client';

import { useCallback, useState } from 'react';
import { usePathname } from 'next/navigation';
import { HeaderNavLink } from '@/components/HeaderNavLink';
import { MobileMoreSheet } from '@/components/mobile/MobileMoreSheet';
import { IconMore, primaryTabIcon } from '@/components/mobile/nav-icons';
import {
  isMobileMoreRoute,
  MOBILE_PRIMARY_TABS,
} from '@/lib/nav/mobile-nav';

export function MobileTabBar({ unreadEmails, onOpenMore }: { unreadEmails: number; onOpenMore: () => void }) {
  const nav = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);

  const moreActive = isMobileMoreRoute(nav) || moreOpen;
  const closeMore = useCallback(() => setMoreOpen(false), []);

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
            onOpenMore();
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
