import { expect, test, type Page } from '@playwright/test';
import { ADMIN_URL, SITE_URL } from '../playwright.config';

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
}

test('админка открывается и получает ответ API', async ({ page }) => {
  const errors = collectErrors(page);

  await page.goto(ADMIN_URL);

  await expect(page.getByRole('status')).toHaveText('API работает');
  expect(errors).toEqual([]);
});

test('демо-сайт открывается и получает ответ API', async ({ page }) => {
  const errors = collectErrors(page);

  await page.goto(SITE_URL);

  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('API работает');
  expect(errors).toEqual([]);
});

test('программа дня на демо-сайте появляется по мере прокрутки', async ({ page }) => {
  await page.goto(SITE_URL);
  const lastStep = page.getByRole('listitem', { includeHidden: true }).last();
  await expect(lastStep).toBeHidden();

  await page.mouse.move(100, 100);
  await expect(async () => {
    await page.mouse.wheel(0, 600);
    await expect(lastStep).toBeVisible({ timeout: 200 });
  }).toPass();
});

test.describe('при prefers-reduced-motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('программа дня видна сразу, без прокрутки', async ({ page }) => {
    await page.goto(SITE_URL);

    await expect(page.getByRole('status')).toHaveText('API работает');
    for (const step of await page.getByRole('listitem', { includeHidden: true }).all()) {
      await expect(step).toBeVisible();
    }
  });
});
