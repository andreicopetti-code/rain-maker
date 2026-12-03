'use client';

import '@/app/billing/billing.css';
import { usePathname } from 'next/navigation';
import { AppHeader } from '@/components/AppHeader';
import { AppPageCachePanes, AppPageCacheProvider } from '@/components/AppPageCache';
import { SubscriptionBanner } from '@/components/billing/SubscriptionBanner';
import { InstallAppBanner } from '@/components/mobile/InstallAppPrompt';
import { MobileTabBar } from '@/components/mobile/MobileTabBar';
import { ServiceWorkerRegister } from '@/components/pwa/ServiceWorkerRegister';
import { ThemeProvider } from '@/components/ThemeProvider';
import { FunnelChromeProvider } from '@/lib/funnel/funnel-chrome-context';
import { InstallAppProvider } from '@/lib/pwa/use-install-app';
import { useMobileShellHeight } from '@/lib/ui/use-mobile-shell-height';

const PUBLIC_PREFIXES = ['/', '/login', '/register', '/auth', '/precos', '/convite'];

function isPublicRoute(pathname: string): boolean {
  if (pathname === '/') return true;
  return PUBLIC_PREFIXES.some(
    (prefix) => prefix !== '/' && pathname.startsWith(prefix),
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
        <InstallAppProvider>
          <FunnelChromeProvider>
            <AppPageCacheProvider>
              <div className="app-shell">
                <AppHeader />
                {!pathname.startsWith('/billing') && <SubscriptionBanner />}
                <div className="app-shell-content">
                  <AppPageCachePanes>{children}</AppPageCachePanes>
                </div>
                <InstallAppBanner />
                <MobileTabBar />
              </div>
            </AppPageCacheProvider>
          </FunnelChromeProvider>
        </InstallAppProvider>
      )}
    </ThemeProvider>
  );
}
