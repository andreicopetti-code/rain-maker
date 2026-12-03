import type { Page } from '@playwright/test';

/** data-testid (novo) + classe legada — smoke funciona antes/depois do deploy. */
export const TAB_BAR = '[data-testid="mobile-tab-bar"], nav.mobile-tab-bar';
export const FUNNEL_FAB = '[data-testid="funnel-fab"], button.funnel-fab';
export const DEAL_MODAL = '[data-testid="deal-modal"], .modal.modal--deal';
export const CNPJ_ACTIONS = '[data-testid="cnpj-card-actions"], .cnpj-card-actions';

export function e2eCredentials(): { email: string; password: string } | null {
  const email = process.env.E2E_EMAIL?.trim();
  const password = process.env.E2E_PASSWORD?.trim();
  if (!email || !password) return null;
  return { email, password };
}

/** Login via formulário público → /funil. */
export async function loginAsE2EUser(page: Page): Promise<void> {
  const creds = e2eCredentials();
  if (!creds) {
    throw new Error('E2E_EMAIL e E2E_PASSWORD são obrigatórios para o smoke autenticado.');
  }

  await page.goto('/login?redirect=/funil', { waitUntil: 'domcontentloaded' });
  await page.locator('#email').fill(creds.email);
  await page.locator('#password').fill(creds.password);
  await page.getByRole('button', { name: /^Entrar$/ }).click();
  await page.waitForURL(/\/funil/, { timeout: 45_000 });
  await page.locator(TAB_BAR).first().waitFor({ state: 'visible', timeout: 30_000 });
}

export async function expectTabBarVisible(page: Page): Promise<void> {
  const bar = page.locator(TAB_BAR).first();
  await bar.waitFor({ state: 'visible' });
  const box = await bar.boundingBox();
  if (!box) throw new Error('Tab bar sem bounding box');
  // Deve ficar na faixa inferior do viewport 390×844 (com margem de safe-area).
  if (box.y + box.height < 700) {
    throw new Error(`Tab bar longe do rodapé (y=${box.y}, h=${box.height})`);
  }
  if (box.width < 300) {
    throw new Error(`Tab bar estreita demais (w=${box.width})`);
  }
}
