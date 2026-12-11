/** Rotas principais do RainMaker. */
export const MAIN_NAV_HREFS = [
  '/funil',
  '/agenda',
  '/dashboard',
  '/contatos',
  '/emails',
  '/empresas',
  '/ceo',
] as const;

export type MainNavHref = (typeof MAIN_NAV_HREFS)[number];
