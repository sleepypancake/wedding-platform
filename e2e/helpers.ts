import { expect, type Page } from '@playwright/test';
import { COUPLE_EMAIL, PASSWORD } from './accounts';

export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    // 401 — ожидаемый ответ без сессии, браузер всё равно пишет о нём в консоль
    if (message.type() === 'error' && !message.text().includes('status of 401')) {
      errors.push(message.text());
    }
  });
  return errors;
}

export async function signIn(page: Page, password = PASSWORD, email = COUPLE_EMAIL): Promise<void> {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Пароль').fill(password);
  await page.getByRole('button', { name: 'Войти' }).click();
}

export async function expectHome(page: Page): Promise<void> {
  await expect(page.getByText(COUPLE_EMAIL)).toBeVisible();
}
