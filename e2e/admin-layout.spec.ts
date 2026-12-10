import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { ADMIN_URL } from '../playwright.config';
import { LAYOUT_EMAIL, PASSWORD, WEDDING } from './accounts';
import { collectErrors, signIn } from './helpers';

// Оформление админки (план admin-design, этапы 5–6): ни один экран не уезжает вбок,
// разделы свадьбы на телефоне — прокручиваемая полоса, всё проходится с клавиатуры.

const WIDTHS = [320, 375, 1280];
const SECTIONS = [
  'Настройки',
  'Гости',
  'Приглашения',
  'Ответы',
  'Анкета',
  'Сайт',
  'Фото',
  'Участники',
];

const sections = (page: Page) => page.getByRole('navigation', { name: 'Разделы свадьбы' });

async function sidewaysOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

// Вход один раз на весь файл: у API лимит попыток входа на почту.
// Сессия сохраняется во временную папку и подставляется каждому тесту.
const SESSION_FILE = join(mkdtempSync(join(tmpdir(), 'wedding-e2e-layout-')), 'session.json');

test.beforeAll(async ({ browser }) => {
  // контекст без сессии: файла с ней ещё нет
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await page.goto(ADMIN_URL);
  await signIn(page, PASSWORD, LAYOUT_EMAIL);
  await expect(page.getByText(LAYOUT_EMAIL)).toBeVisible();
  await context.storageState({ path: SESSION_FILE });
  await context.close();
});

test.use({ storageState: SESSION_FILE });

test.afterAll(() => rmSync(dirname(SESSION_FILE), { recursive: true, force: true }));

// Адрес свадьбы пары из списка свадеб
async function openWedding(page: Page): Promise<string> {
  await page.goto(ADMIN_URL);
  const link = page.getByRole('link', { name: WEDDING.name, exact: true });
  const href = await link.getAttribute('href');
  if (!href) throw new Error('Нет ссылки на свадьбу');
  return href;
}

test('все экраны админки без боковой прокрутки на 320, 375 и 1280 px', async ({ page }) => {
  const errors = collectErrors(page);
  const base = await openWedding(page);
  // альбом нужен, чтобы проверить и его страницу
  const created = await page.request.post(`${ADMIN_URL}/api${base}/albums`, {
    data: { name: 'E2E оформление' },
  });
  expect(created.ok()).toBe(true);
  const { id: albumId } = (await created.json()) as { id: string };

  const pages: [string, string][] = [
    ['/', 'Мои свадьбы'],
    [base, 'Настройки свадьбы'],
    [`${base}/guests`, 'Гости'],
    [`${base}/invitations`, 'Приглашения'],
    [`${base}/responses`, 'Ответы гостей'],
    [`${base}/questions`, 'Анкета'],
    // сайта у этой свадьбы нет — проверяется состояние «Сайт ещё не подключён»
    [`${base}/site`, 'Сайт'],
    [`${base}/gallery`, 'Фото'],
    [`${base}/gallery/albums/${albumId}`, 'E2E оформление'],
    [`${base}/gallery/queue`, 'Очередь проверки'],
    [`${base}/members`, 'Участники'],
  ];

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    for (const [path, heading] of pages) {
      await page.goto(`${ADMIN_URL}${path}`);
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
      expect(await sidewaysOverflow(page), `${path} на ${width} px`).toBe(0);
    }
  }

  // вход и задание пароля — без сессии
  await page.context().clearCookies();
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${ADMIN_URL}/login`);
    await expect(page.getByRole('heading', { name: 'Вход в админку' })).toBeVisible();
    expect(await sidewaysOverflow(page), `/login на ${width} px`).toBe(0);
    await page.goto(`${ADMIN_URL}/accept-link#e2e-token`);
    await expect(page.getByRole('heading', { name: 'Задайте пароль' })).toBeVisible();
    expect(await sidewaysOverflow(page), `/accept-link на ${width} px`).toBe(0);
  }

  expect(errors).toEqual([]);
});

test('текст вдвое крупнее ничего не ломает', async ({ page }) => {
  const base = await openWedding(page);

  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of [base, `${base}/guests`, `${base}/members`]) {
      await page.goto(`${ADMIN_URL}${path}`);
      await expect(sections(page)).toBeVisible();
      await page.addStyleTag({ content: 'html { font-size: 200% }' });
      expect(await sidewaysOverflow(page), `${path} на ${width} px`).toBe(0);
    }
  }
});

test('на телефоне разделы — одна прокручиваемая полоса, текущий раздел виден', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  const base = await openWedding(page);

  // открыли сразу последний раздел: полоса прокручена к нему
  await page.goto(`${ADMIN_URL}${base}/members`);
  const nav = sections(page);
  const current = nav.getByRole('link', { name: 'Участники' });
  await expect(current).toHaveAttribute('aria-current', 'page');
  await expect(current).toBeInViewport({ ratio: 1 });

  const box = await nav.boundingBox();
  const link = await current.boundingBox();
  // одна строка, а не перенос, и ссылки не ниже 44 px
  expect(box!.height).toBeLessThan(link!.height * 2);
  expect(link!.height).toBeGreaterThanOrEqual(44);

  // переход по полосе — обычная ссылка со своим адресом, «Назад» возвращает обратно
  await nav.getByRole('link', { name: 'Гости' }).click();
  await expect(page).toHaveURL(`${ADMIN_URL}${base}/guests`);
  await expect(nav.getByRole('link', { name: 'Гости' })).toHaveAttribute('aria-current', 'page');
  await page.goBack();
  await expect(page).toHaveURL(`${ADMIN_URL}${base}/members`);
});

test('разделы проходятся с клавиатуры по порядку, фокус виден', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const base = await openWedding(page);
  await page.goto(`${ADMIN_URL}${base}`);
  const nav = sections(page);

  await nav.getByRole('link', { name: SECTIONS[0] }).focus();
  for (const name of SECTIONS) {
    const link = nav.getByRole('link', { name, exact: true });
    await expect(link).toBeFocused();
    // кольцо фокуса в 3 px (ring-3) — видно, где фокус
    expect(await link.evaluate((element) => getComputedStyle(element).boxShadow)).toContain('3px');
    if (name !== SECTIONS.at(-1)) await page.keyboard.press('Tab');
  }

  await nav.getByRole('link', { name: 'Ответы' }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`${ADMIN_URL}${base}/responses`);
  await expect(page.getByRole('heading', { name: 'Ответы гостей' })).toBeVisible();
});

test('без анимаций, если в системе просят их убрать', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const base = await openWedding(page);
  await page.goto(`${ADMIN_URL}${base}/guests`);
  await page.getByRole('button', { name: 'Добавить гостя', exact: true }).click();

  const duration = await page
    .getByRole('dialog')
    .evaluate((element) => parseFloat(getComputedStyle(element).animationDuration));
  expect(duration).toBeLessThan(0.001);
});
