import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL?.replace(/\/$/, '') || 'https://www.rainmaker.ia.br';

/**
 * Smoke mobile (~iPhone 12/13): 390×844.
 * Não sobe Next local — aponta para E2E_BASE_URL (prod/preview/local).
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL,
    ...devices['iPhone 13'],
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: 'pt-BR',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [{ name: 'mobile-chromium', use: { browserName: 'chromium' } }],
});
