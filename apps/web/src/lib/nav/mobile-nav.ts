import { APP_AI_NAV_LABEL } from '@/lib/brand';
import type { MainNavHref } from '@/lib/nav/main-nav';

export type MobilePrimaryTab = {
  href: MainNavHref;
  label: string;
  ariaLabel: string;
};

/** Tabs inferiores — ordem do polegar (docs/MOBILE.md). */
export const MOBILE_PRIMARY_TABS: readonly MobilePrimaryTab[] = [
  { href: '/funil', label: 'Funil', ariaLabel: 'Funil de vendas' },
  { href: '/agenda', label: 'Agenda', ariaLabel: 'Agenda' },
  { href: '/contatos', label: 'Contatos', ariaLabel: 'Contatos' },
  { href: '/empresas', label: 'Empresas', ariaLabel: 'Consulta CNPJ' },
  { href: '/ceo', label: APP_AI_NAV_LABEL, ariaLabel: 'RainMaker IA' },
] as const;

export type MobileMoreItem = {
  href: string;
  label: string;
  ariaLabel: string;
  badgeKey?: 'emails';
};

/** Rotas secundárias no sheet “Mais”. */
export const MOBILE_MORE_ITEMS: readonly MobileMoreItem[] = [
  { href: '/dashboard', label: 'Dashboard', ariaLabel: 'Dashboard' },
  { href: '/emails', label: 'E-mails', ariaLabel: 'E-mails', badgeKey: 'emails' },
  { href: '/configuracoes', label: 'Configurações', ariaLabel: 'Configurações' },
  { href: '/billing', label: 'Planos e cobrança', ariaLabel: 'Planos e cobrança' },
] as const;

const PAGE_TITLES: Record<string, string> = {
  '/funil': 'Funil',
  '/agenda': 'Agenda',
  '/dashboard': 'Dashboard',
  '/contatos': 'Contatos',
  '/emails': 'E-mails',
  '/empresas': 'Empresas',
  '/ceo': APP_AI_NAV_LABEL,
  '/configuracoes': 'Configurações',
  '/billing': 'Planos',
};

export function mobilePageTitle(pathname: string): string {
  const exact = PAGE_TITLES[pathname];
  if (exact) return exact;
  const hit = Object.keys(PAGE_TITLES).find(
    (href) => pathname === href || pathname.startsWith(`${href}/`),
  );
  return hit ? PAGE_TITLES[hit]! : 'RainMaker';
}

export function isMobileMoreRoute(pathname: string): boolean {
  return MOBILE_MORE_ITEMS.some(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  );
}
