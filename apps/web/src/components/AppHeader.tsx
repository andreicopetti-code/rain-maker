'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { getUnreadEmailCount } from '@/app/emails/actions';
import { usePageCache } from '@/components/AppPageCache';
import { FunnelHeaderTools } from '@/components/funnel/FunnelHeaderTools';
import { HeaderNavLink } from '@/components/HeaderNavLink';
import {
  IconAgenda,
  IconCeo,
  IconContatos,
  IconDashboard,
  IconEmails,
  IconEmpresas,
  IconFunil,
  IconMoon,
  IconSun,
} from '@/components/mobile/nav-icons';
import { UserMenu } from '@/components/UserMenu';
import { useTheme } from '@/components/ThemeProvider';
import { APP_AI_NAME, APP_AI_NAV_LABEL, APP_LOGO_PATH, APP_NAME } from '@/lib/brand';
import { MAIN_NAV_HREFS } from '@/lib/nav/main-nav';

export function AppHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { activeNavKey } = usePageCache();
  const nav = activeNavKey ?? pathname;
  // Chrome segue a aba visual (inclui pushState sem soft nav).
  const isFunil = nav.startsWith('/funil');
  const isDashboard = nav.startsWith('/dashboard');
  const isAgenda = nav.startsWith('/agenda');
  const isContatos = nav.startsWith('/contatos');
  const isEmails = nav.startsWith('/emails');
  const isCeo = nav.startsWith('/ceo');
  const isEmpresas = nav.startsWith('/empresas');
  const navFunil = nav.startsWith('/funil');
  const [unreadEmails, setUnreadEmails] = useState(0);
  const [, startTransition] = useTransition();
  const { theme, toggleTheme } = useTheme();

  useEffect(() => {
    for (const href of MAIN_NAV_HREFS) {
      router.prefetch(href);
    }
    // Prefetch de novo no idle — aquece RSC das abas antes do 1º toque.
    let idleId: number | undefined;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const warm = () => {
      for (const href of MAIN_NAV_HREFS) {
        router.prefetch(href);
      }
    };
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      idleId = window.requestIdleCallback(warm, { timeout: 1500 });
    } else {
      timeoutId = setTimeout(warm, 400);
    }
    return () => {
      if (idleId != null && 'cancelIdleCallback' in window) {
        window.cancelIdleCallback(idleId);
      }
      if (timeoutId != null) clearTimeout(timeoutId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  useEffect(() => {
    startTransition(async () => {
      const count = await getUnreadEmailCount();
      setUnreadEmails(count);
    });
  }, [isEmails]);

  return (
    <header className={`header${isFunil ? ' header--funnel' : ''}`}>
      <Link href="/funil" className="logo" prefetch aria-label={APP_NAME}>
        <div className="logo-icon">
          <Image src={APP_LOGO_PATH} alt="" width={40} height={40} priority />
        </div>
        <span className="logo-text">
          Rain<span>Maker</span>
        </span>
      </Link>

      <nav className="header-nav" role="navigation" aria-label="Navegação principal">
        <HeaderNavLink href="/funil" active={navFunil} ariaLabel="Funil de vendas">
          <IconFunil size={15} />
          <span>Funil</span>
        </HeaderNavLink>

        <HeaderNavLink href="/agenda" active={isAgenda} ariaLabel="Agenda">
          <IconAgenda size={15} />
          <span>Agenda</span>
        </HeaderNavLink>

        <HeaderNavLink href="/dashboard" active={isDashboard} ariaLabel="Dashboard">
          <IconDashboard size={15} />
          <span>Dashboard</span>
        </HeaderNavLink>

        <HeaderNavLink href="/contatos" active={isContatos} ariaLabel="Contatos">
          <IconContatos size={15} />
          <span>Contatos</span>
        </HeaderNavLink>

        <HeaderNavLink
          href="/emails"
          active={isEmails}
          ariaLabel="E-mails"
          style={{ position: 'relative' }}
        >
          <IconEmails size={15} />
          <span>E-mails</span>
          {unreadEmails > 0 ? (
            <span className="header-nav-badge">
              {unreadEmails > 99 ? '99+' : unreadEmails}
            </span>
          ) : null}
        </HeaderNavLink>

        <HeaderNavLink href="/empresas" active={isEmpresas} ariaLabel="Consulta CNPJ">
          <IconEmpresas size={15} />
          <span>Empresas</span>
        </HeaderNavLink>

        <HeaderNavLink href="/ceo" active={isCeo} ariaLabel={APP_AI_NAME} className="btn-nav-ceo">
          <IconCeo size={15} />
          <span>{APP_AI_NAV_LABEL}</span>
        </HeaderNavLink>
      </nav>

      <FunnelHeaderTools />

      <div className={`header-actions${isFunil ? ' header-actions--with-funnel' : ''}`}>
        <button
          type="button"
          className="btn-theme-toggle"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'}
          title={theme === 'dark' ? 'Modo claro' : 'Modo escuro'}
        >
          {theme === 'dark' ? <IconSun size={18} /> : <IconMoon size={18} />}
        </button>
        <UserMenu />
      </div>
    </header>
  );
}
