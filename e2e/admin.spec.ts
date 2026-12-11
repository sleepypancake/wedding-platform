import { expect, test } from '@playwright/test';
import { ADMIN_URL } from '../playwright.config';
import { COUPLE_EMAIL, LAYOUT_EMAIL, PASSWORD, WEDDING } from './accounts';
import { collectErrors, expectHome, signIn } from './helpers';

const loginHeading = { name: 'Вход в админку' };

test('вход, перезагрузка страницы и выход', async ({ page, context }) => {
  const errors = collectErrors(page);
  await page.goto(ADMIN_URL);
  await expect(page).toHaveURL(`${ADMIN_URL}/login`);

  await signIn(page);

  await expectHome(page);
  // у пары есть и другие свадьбы (сценарий приглашений): ищем свою
  const wedding = page.getByRole('listitem').filter({ hasText: WEDDING.name });
  await expect(wedding).toContainText('Пара');
  // настоящий браузер принял cookie с __Host- и Secure на http://localhost
  expect(await context.cookies()).toMatchObject([
    { name: '__Host-wedding_session', httpOnly: true, secure: true, sameSite: 'Lax', path: '/' },
  ]);

  await page.reload();
  await expectHome(page);

  await page.getByRole('button', { name: 'Выйти' }).click();
  await expect(page.getByRole('heading', loginHeading)).toBeVisible();
  expect(await context.cookies()).toEqual([]);

  await page.goto(ADMIN_URL);
  await expect(page.getByRole('heading', loginHeading)).toBeVisible();
  expect(errors).toEqual([]);
});

test('неверный пароль: ошибка и никакой сессии', async ({ page, context }) => {
  await page.goto(`${ADMIN_URL}/login`);

  // неверная попытка тоже считается в пределе входов на email: не тратим попытки пары
  await signIn(page, 'wrong-test-password', LAYOUT_EMAIL);

  await expect(page.getByRole('alert')).toHaveText('Неверный email или пароль');
  await expect(page).toHaveURL(`${ADMIN_URL}/login`);
  expect(await context.cookies()).toEqual([]);
});

test('без сессии любой адрес ведёт на вход', async ({ page }) => {
  await page.goto(`${ADMIN_URL}/weddings/unknown`);

  await expect(page).toHaveURL(`${ADMIN_URL}/login`);
});

test('вход проходится с клавиатуры', async ({ page }) => {
  await page.goto(`${ADMIN_URL}/login`);
  await expect(page.getByRole('heading', loginHeading)).toBeVisible();

  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Email')).toBeFocused();
  await page.keyboard.type(COUPLE_EMAIL);
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Пароль')).toBeFocused();
  await page.keyboard.type(PASSWORD);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Войти' })).toBeFocused();
  await page.keyboard.press('Enter');

  await expectHome(page);
});
