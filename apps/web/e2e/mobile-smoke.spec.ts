import { expect, test, type Page } from '@playwright/test';
import {
  CNPJ_ACTIONS,
  DEAL_MODAL,
  e2eCredentials,
  expectTabBarVisible,
  FUNNEL_FAB,
  loginAsE2EUser,
  TAB_BAR,
} from './helpers/auth';

const hasAuth = Boolean(e2eCredentials());

async function activeStageLabel(page: Page): Promise<string> {
  return page.evaluate(() => {
    const board = document.querySelector('.board--touch');
    if (!(board instanceof HTMLElement)) throw new Error('Board ausente');
    const width = board.clientWidth || 1;
    const idx = Math.round(board.scrollLeft / width);
    const slide = board.querySelectorAll('.board-stage-slide')[idx];
    const name = slide?.querySelector('.col-name')?.textContent?.trim();
    if (!name) throw new Error('Estágio ativo sem rótulo');
    return name;
  });
}

async function swipeFunnel(page: Page, direction: 'next' | 'prev'): Promise<void> {
  const board = page.locator('.board--touch');
  await board.waitFor({ state: 'visible' });

  // O board usa scroll-snap horizontal; scrollBy dispara o listener de estágio.
  await board.evaluate((el, dir) => {
    const delta = dir === 'next' ? el.clientWidth : -el.clientWidth;
    el.scrollBy({ left: delta, behavior: 'auto' });
  }, direction);

  await page.waitForTimeout(350);
}

test.describe('mobile public', () => {
  test('login carrega em 390×844', async ({ page }) => {
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#email')).toBeVisible();
    await expect(page.locator('#password')).toBeVisible();
    await expect(page.getByRole('button', { name: /Entrar/ })).toBeVisible();
    const vp = page.viewportSize();
    expect(vp?.width).toBe(390);
    expect(vp?.height).toBe(844);
  });
});

test.describe('mobile smoke autenticado', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(!hasAuth, 'Defina E2E_EMAIL e E2E_PASSWORD para o smoke autenticado');
    await loginAsE2EUser(page);
  });

  test('tab bar presente + troca de abas', async ({ page }) => {
    await expectTabBarVisible(page);

    // Accessible name = aria-label das tabs primárias (mobile-nav.ts).
    const tabs = [
      { name: 'Agenda', path: /\/agenda/ },
      { name: 'Contatos', path: /\/contatos/ },
      { name: 'Consulta CNPJ', path: /\/empresas/ },
      { name: 'RainMaker IA', path: /\/ceo/ },
      { name: 'Funil de vendas', path: /\/funil/ },
    ] as const;

    const bar = page.locator(TAB_BAR).first();
    for (const tab of tabs) {
      // Corte direto: sem skeleton; panes keep-alive sem transition.
      const skeletonFlash = page.locator('.mobile-route-skel-root');
      await bar.getByRole('link', { name: tab.name }).click();
      await expect(skeletonFlash).toHaveCount(0);
      await page.waitForURL(tab.path, { timeout: 30_000 });
      await expect(skeletonFlash).toHaveCount(0);
      await expectTabBarVisible(page);

      const activePane = page.locator('.app-page-cache-pane.is-active').first();
      await expect(activePane).toBeVisible();
      const transition = await activePane.evaluate((el) => getComputedStyle(el).transitionProperty);
      expect(transition === 'none' || transition === '').toBeTruthy();
    }

    // 2ª visita: keep-alive + pushState (sem soft nav) — panes montados, troca visual.
    await bar.getByRole('link', { name: 'Contatos' }).click();
    await page.waitForURL(/\/contatos/, { timeout: 30_000 });
    await bar.getByRole('link', { name: 'Funil de vendas' }).click();
    await page.waitForURL(/\/funil/, { timeout: 30_000 });
    const paneCount = await page.locator('.app-page-cache-pane').count();
    expect(paneCount).toBeGreaterThanOrEqual(2);

    // Volta a Contatos: deve permanecer ≥2 panes (freeze, sem remount único).
    await bar.getByRole('link', { name: 'Contatos' }).click();
    await page.waitForURL(/\/contatos/, { timeout: 10_000 });
    expect(await page.locator('.app-page-cache-pane').count()).toBeGreaterThanOrEqual(2);
    await expect(page.locator('.app-page-cache-pane.is-active')).toBeVisible();
  });

  test('funil: swipe de estágio + modal Novo deal', async ({ page }) => {
    await page.goto('/funil', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.board--touch')).toBeVisible();
    await expectTabBarVisible(page);

    const before = await activeStageLabel(page);
    await swipeFunnel(page, 'next');
    const after = await activeStageLabel(page);
    expect(after.length).toBeGreaterThan(0);
    // Com ≥2 estágios o swipe deve mudar o rótulo; com 1 só, permanece.
    const stageCount = await page.locator('.board-stage-slide').count();
    if (stageCount > 1) {
      expect(after).not.toBe(before);
    }

    await page.locator(FUNNEL_FAB).first().click();
    const modal = page.locator(DEAL_MODAL).first();
    await expect(modal).toBeVisible();
    await expect(modal.getByText('Novo Deal')).toBeVisible();
    await modal.locator('.btn-close').click();
    await expect(modal).toBeHidden();
    await expectTabBarVisible(page);
  });

  test('empresas: ações CNPJ visíveis na viewport', async ({ page }) => {
    await page.goto('/empresas', { waitUntil: 'domcontentloaded' });
    await expectTabBarVisible(page);
    await expect(page.locator('.cnpj-input')).toBeVisible();

    const cnpj = (process.env.E2E_CNPJ || '00000000000191').replace(/\D/g, '');
    await page.locator('.cnpj-input').fill(cnpj);
    await page.getByRole('button', { name: /^Buscar$/ }).click();

    const preview = page.locator('.cnpj-preview-card');
    const notFound = page.getByText(/CNPJ não encontrado/i);
    await Promise.race([
      preview.waitFor({ state: 'visible', timeout: 25_000 }),
      notFound.waitFor({ state: 'visible', timeout: 25_000 }),
    ]);

    if (await notFound.isVisible().catch(() => false)) {
      test.info().annotations.push({
        type: 'note',
        description: `CNPJ ${cnpj} ausente na base — smoke de ações pulado; tab bar ok`,
      });
      await expectTabBarVisible(page);
      return;
    }

    const detailBtn = page.getByRole('button', { name: /Ver dados completos/i });
    if (await detailBtn.isDisabled()) {
      test.info().annotations.push({
        type: 'note',
        description: 'Unlock CNPJ indisponível (crédito/UF) — valida só preview + tab bar',
      });
      await expect(preview).toBeVisible();
      await expectTabBarVisible(page);
      return;
    }

    await detailBtn.click();
    const actions = page.locator(CNPJ_ACTIONS).first();
    await expect(actions).toBeVisible({ timeout: 20_000 });
    await expect(actions.getByRole('button', { name: /Enviar para Leads/i })).toBeVisible();
    await expect(actions.getByRole('button', { name: /Copiar CNPJ/i })).toBeVisible();

    const box = await actions.boundingBox();
    expect(box).toBeTruthy();
    if (!box) return;
    // Não pode estourar a direita do viewport (regressão de clip).
    expect(box.x + box.width).toBeLessThanOrEqual(390 + 1);
    expect(box.x).toBeGreaterThanOrEqual(-1);
    await expectTabBarVisible(page);
  });

  test('Mais sheet permanece aberta + billing rola + etapas cabem', async ({ page }) => {
    await expectTabBarVisible(page);

    // Sheet Mais não pode fechar sozinha após fetch de unread / re-render.
    await page.getByRole('button', { name: 'Mais' }).click();
    const sheet = page.getByRole('dialog', { name: 'Mais' });
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(600);
    await expect(sheet).toBeVisible();

    await sheet.getByRole('link', { name: 'Planos e cobrança' }).click();
    await page.waitForURL(/\/billing/, { timeout: 30_000 });
    await expect(sheet).toBeHidden();

    const billing = page.locator('.billing-page').first();
    await expect(billing).toBeVisible();
    const canScroll = await billing.evaluate((el) => el.scrollHeight > el.clientHeight + 8);
    if (canScroll) {
      const before = await billing.evaluate((el) => el.scrollTop);
      await billing.evaluate((el) => {
        el.scrollTop = Math.min(el.scrollHeight, el.clientHeight + 120);
      });
      const after = await billing.evaluate((el) => el.scrollTop);
      expect(after).toBeGreaterThan(before);
    }

    await page.getByRole('button', { name: 'Mais' }).click();
    await expect(page.getByRole('dialog', { name: 'Mais' })).toBeVisible();
    await page.getByRole('dialog', { name: 'Mais' }).getByRole('link', { name: 'Configurações' }).click();
    await page.waitForURL(/\/configuracoes/, { timeout: 30_000 });

    const addBtn = page.getByRole('button', { name: /\+ Adicionar etapa/ });
    await expect(addBtn).toBeVisible();
    const addBox = await addBtn.boundingBox();
    expect(addBox).toBeTruthy();
    if (!addBox) return;
    expect(addBox.x + addBox.width).toBeLessThanOrEqual(390 + 1);
    expect(addBox.x).toBeGreaterThanOrEqual(-1);
  });
});
