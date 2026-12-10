import { expect, test, type Page } from '@playwright/test';
import { ADMIN_URL, DOLCE_LIVE_URL } from '../playwright.config';
import { ADMIN_EMAIL, COUPLE_EMAIL, SITE_WEDDING } from './accounts';
import { collectErrors, signIn, solidPng } from './helpers';

// Наполнение сайта из админки (план site-content): администратор подключает сайт, пара
// заполняет разделы и публикует, сайт dolce-vita на живом API показывает опубликованное.
// Один сценарий по шагам: входы в админку ограничены по частоте.

test.describe.configure({ mode: 'serial' });

const SITE_PAGE = (id: string) => `${ADMIN_URL}/weddings/${id}/site`;

async function openSite(page: Page, email: string) {
  await page.goto(ADMIN_URL);
  await signIn(page, undefined, email);
  await expect(page.getByText(email)).toBeVisible();
  await page.goto(SITE_PAGE(SITE_WEDDING.id));
  await expect(page.getByRole('heading', { name: 'Сайт', level: 2 })).toBeVisible();
}

async function saveSection(page: Page) {
  await page.getByRole('button', { name: 'Сохранить раздел' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Сохранено' })).toBeVisible();
}

test('до публикации сайт показывает «Сайт скоро откроется» без личных данных', async ({ page }) => {
  await page.goto(`${DOLCE_LIVE_URL}/ru`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Сайт скоро откроется');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
});

test('администратор подключает сайт с дизайном dolce-vita', async ({ page }) => {
  await openSite(page, ADMIN_EMAIL);
  await page.getByRole('button', { name: 'Создать сайт' }).click();
  await expect(page.getByRole('heading', { name: 'Приветствие' })).toBeVisible();
});

test('пара заполняет разделы, публикует и видит сайт гостей', async ({
  page,
  context,
}, testInfo) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await openSite(page, COUPLE_EMAIL);

  await test.step('приветствие', async () => {
    await page.getByLabel(/^Первое имя/).fill('Анна');
    await page.getByLabel(/^Второе имя/).fill('Михаил');
    await page.getByLabel(/^Девиз, первая строка/).fill('Одно лето. Одна любовь.');
    await saveSection(page);
  });

  await test.step('расписание: два события, второе — выше', async () => {
    await page.getByRole('button', { name: /^Расписание/ }).click();
    for (const [time, title] of [
      ['18:00', 'Ужин в саду'],
      ['16:00', 'Церемония'],
    ]) {
      await page.getByRole('button', { name: '+ Добавить событие' }).click();
      const block = page
        .getByRole('listitem')
        .filter({ has: page.getByLabel(/^Время/) })
        .last();
      await block.getByLabel(/^Время/).fill(time!);
      await block.getByLabel(/^Название/).fill(title!);
      await block.getByRole('radiogroup', { name: 'Картинка' }).getByText('Кольца').click();
    }
    await page.getByRole('button', { name: 'Выше: 16:00 · Церемония' }).click();
    await saveSection(page);
  });

  await test.step('место: точка с адресом', async () => {
    await page.getByRole('button', { name: /^Место/ }).click();
    await page.getByRole('button', { name: '+ Добавить точку' }).click();
    await page.getByLabel(/^Название/).fill('Сад у озера');
    await page.getByLabel(/^Адрес/).fill('Набережная, 1');
    await page.getByLabel(/^Ссылка маршрута/).fill('https://example.test/route');
    await saveSection(page);
  });

  await test.step('дресс-код: фото палитры загружается и видно превью', async () => {
    await page.getByRole('button', { name: /^Дресс-код/ }).click();
    await page.getByLabel(/^Настроение/).fill('Цвета итальянского лета');
    await page
      .getByRole('group', { name: 'Фото палитры' })
      .locator('input[type="file"]')
      .setInputFiles({
        name: 'palette.png',
        mimeType: 'image/png',
        buffer: solidPng(64, 32, [120, 150, 200]),
      });
    await expect(page.getByRole('img', { name: 'Фото палитры' })).toBeVisible();
    await saveSection(page);
  });

  await page.screenshot({ path: testInfo.outputPath('admin-site-desktop.png'), fullPage: true });

  await test.step('предпросмотр — в новой вкладке, с плашкой', async () => {
    const [preview] = await Promise.all([
      context.waitForEvent('page'),
      page.getByRole('button', { name: 'Предпросмотр' }).click(),
    ]);
    await expect(preview).toHaveURL(/\/preview\?key=/);
    await expect(preview.getByRole('note')).toHaveText(/Предпросмотр/);
    await expect(preview.getByRole('heading', { level: 1 })).toHaveText(/Анна\s*и Михаил/);
    await preview.close();
  });

  await test.step('публикация и праздничный момент', async () => {
    await page.getByRole('button', { name: 'Опубликовать', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Опубликовать' }).click();
    await expect(page.getByText('Сайт открыт для гостей')).toBeVisible();
    await page.getByRole('button', { name: 'Готово' }).click();
    await expect(page.getByText(/^Опубликован /)).toBeVisible();
  });

  await test.step('сайт гостей показывает опубликованное', async () => {
    const site = await context.newPage();
    // API сбрасывает кэш сайта сразу после ответа на публикацию — запрос может прийти чуть позже
    await expect
      .poll(async () => {
        await site.goto(`${DOLCE_LIVE_URL}/ru`);
        return site.getByRole('heading', { level: 1 }).textContent();
      })
      .toMatch(/Анна\s*и Михаил/);
    const times = site.locator('.sched-list time');
    await expect(times).toHaveText(['16:00', '18:00']);
    await expect(site.getByRole('heading', { name: 'Сад у озера' })).toBeVisible();
    // пустые пожелания скрыты вместе с пунктом меню
    await expect(site.getByRole('heading', { name: 'Пожелания' })).toHaveCount(0);
    // фото — через сервер сайта, а не ссылкой на хранилище
    const palette = site.getByRole('img', { name: 'Палитра' });
    await expect(palette).toHaveAttribute('src', /^\/content-media\/[0-9a-f-]+\/display$/);
    const response = await site.request.get(
      `${DOLCE_LIVE_URL}${await palette.getAttribute('src')}`,
    );
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe('image/webp');
    await site.close();
  });

  await test.step('правка после публикации доходит до сайта после «Опубликовать изменения»', async () => {
    await page.getByRole('button', { name: /^Приветствие/ }).click();
    await page.getByLabel(/^Второе имя/).fill('Пётр');
    await saveSection(page);
    await expect(page.getByText('Есть неопубликованные изменения')).toBeVisible();
    await page.getByRole('button', { name: 'Опубликовать изменения' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Опубликовать' }).click();
    await expect(page.getByText(/^Опубликован /)).toBeVisible();

    const site = await context.newPage();
    await expect
      .poll(async () => {
        await site.goto(`${DOLCE_LIVE_URL}/ru`);
        return site.getByRole('heading', { level: 1 }).textContent();
      })
      .toMatch(/Анна\s*и Пётр/);
    await site.close();
  });

  await test.step('телефон: разделы раскрываются карточками, строка публикации внизу', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(page.getByRole('button', { name: /^Приветствие/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    // строка публикации прилипает к низу экрана: видна, хотя форма длиннее экрана
    await expect(page.getByRole('button', { name: 'Предпросмотр' })).toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath('admin-site-phone.png'), fullPage: true });
    await page.setViewportSize({ width: 320, height: 700 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBe(0);
  });

  await test.step('снятие с публикации возвращает заглушку', async () => {
    await page.getByRole('button', { name: 'Снять с публикации' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Снять с публикации' }).click();
    await expect(page.getByText('Снят с публикации')).toBeVisible();
    const site = await context.newPage();
    await expect
      .poll(async () => {
        await site.goto(`${DOLCE_LIVE_URL}/ru`);
        return site.getByRole('heading', { level: 1 }).textContent();
      })
      .toBe('Сайт скоро откроется');
    await site.close();
  });

  expect(errors).toEqual([]);
});
