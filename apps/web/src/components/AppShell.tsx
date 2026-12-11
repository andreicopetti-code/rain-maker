'use client';

import '@/app/billing/billing.css';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppHeader } from '@/components/AppHeader';
import { RouteLock } from '@/components/nav/RouteLock';
import { ScreenPreloader } from '@/components/nav/ScreenPreloader';
import { SubscriptionBanner } from '@/components/billing/SubscriptionBanner';
import { InstallAppBanner } from '@/components/mobile/InstallAppPrompt';
import { MobileTabBar } from '@/components/mobile/MobileTabBar';
import { ServiceWorkerRegister } from '@/components/pwa/ServiceWorkerRegister';
import { ThemeProvider } from '@/components/ThemeProvider';
import { FunnelChromeProvider } from '@/lib/funnel/funnel-chrome-context';
import { fetchShellStatus } from '@/lib/nav/shell-status';
import { InstallAppProvider } from '@/lib/pwa/use-install-app';
import { useMobileShellHeight } from '@/lib/ui/use-mobile-shell-height';

const PUBLIC_PREFIXES = ['/', '/login', '/register', '/auth', '/precos', '/convite'];

function isPublicRoute(pathname: string): boolean {
  if (pathname === '/') return true;
  return PUBLIC_PREFIXES.some(
    (prefix) => prefix !== '/' && pathname.startsWith(prefix),
  );
}

function AuthenticatedShell({ children, pathname }: { children: React.ReactNode; pathname: string }) {
  const [unreadEmails, setUnreadEmails] = useState(0);
  const unreadRequest = useRef<AbortController | null>(null);
  const refreshUnread = useCallback(() => {
    unreadRequest.current?.abort();
    const request = new AbortController();
    unreadRequest.current = request;
    void fetchShellStatus<number>('unread', { signal: request.signal })
      .then((count) => {
        if (!request.signal.aborted) setUnreadEmails(count);
      })
      .catch(() => { /* An unavailable badge must not affect navigation. */ });
  }, []);

  const isEmails = pathname.startsWith('/emails');
  useEffect(() => {
    refreshUnread();
    return () => unreadRequest.current?.abort();
  }, [isEmails, refreshUnread]);

  return (
    <InstallAppProvider>
      <FunnelChromeProvider>
        <div className="app-shell">
          <RouteLock />
          <ScreenPreloader />
          <AppHeader unreadEmails={unreadEmails} />
          {!pathname.startsWith('/billing') && <SubscriptionBanner />}
          <div className="app-shell-content">{children}</div>
          <InstallAppBanner />
          <MobileTabBar unreadEmails={unreadEmails} onOpenMore={refreshUnread} />
        </div>
      </FunnelChromeProvider>
    </InstallAppProvider>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  useMobileShellHeight();

  return (
    <ThemeProvider>
      <ServiceWorkerRegister />
      {isPublicRoute(pathname) ? (
        children
      ) : (
        <AuthenticatedShell pathname={pathname}>{children}</AuthenticatedShell>
      )}
    </ThemeProvider>
  );
}
