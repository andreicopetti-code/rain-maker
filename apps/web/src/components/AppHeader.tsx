'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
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
import {
  APP_AI_NAME,
  APP_AI_NAV_LABEL,
  APP_LOGO_WORDMARK_ON_DARK_PATH,
  APP_LOGO_WORDMARK_PATH,
  APP_NAME,
} from '@/lib/brand';

export function AppHeader({ unreadEmails }: { unreadEmails: number }) {
  const nav = usePathname();
  const isFunil = nav.startsWith('/funil');
  const isDashboard = nav.startsWith('/dashboard');
  const isAgenda = nav.startsWith('/agenda');
  const isContatos = nav.startsWith('/contatos');
  const isEmails = nav.startsWith('/emails');
  const isCeo = nav.startsWith('/ceo');
  const isEmpresas = nav.startsWith('/empresas');
  const { theme, toggleTheme } = useTheme();

  return (
    <header className={`header${isFunil ? ' header--funnel' : ''}`}>
      <Link href="/funil" className="logo" prefetch aria-label={APP_NAME}>
        <Image
          className="logo-wordmark logo-wordmark--light"
          src={APP_LOGO_WORDMARK_PATH}
          alt=""
          width={1600}
          height={378}
          priority
        />
        <Image
          className="logo-wordmark logo-wordmark--dark"
          src={APP_LOGO_WORDMARK_ON_DARK_PATH}
          alt=""
          width={1600}
          height={378}
          priority
        />
      </Link>

      <nav className="header-nav" role="navigation" aria-label="Navegação principal">
        <HeaderNavLink href="/funil" active={isFunil} ariaLabel="Funil de vendas">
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
