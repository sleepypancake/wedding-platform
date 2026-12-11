import { expect, test, type Page } from '@playwright/test';
import { ADMIN_URL, DOLCE_LIVE_URL } from '../playwright.config';
import { ADMIN_EMAIL, COUPLE_EMAIL, SITE_WEDDING } from './accounts';
import { collectErrors, signIn, solidPng } from './helpers';

// Наполнение сайта из админки (план site-content): администратор подключает сайт, пара
// заполняет разделы и публикует, сайт dolce-vita на живом API показывает опубликованное.
// Затем RSVP (план rsvp-site): гость отвечает в блоке на главной по личной ссылке, пара —
// из админки после срока, история показывает обе правки. Сценарии идут по порядку: входы
// в админку ограничены по частоте, поэтому у каждого — один вход.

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
  await page.goto(ADMIN_URL);
  await signIn(page, undefined, ADMIN_EMAIL);
  await expect(page.getByText(ADMIN_EMAIL)).toBeVisible();

  // адрес сайта задан до подключения: сайт берёт его основным адресом (план site-domains),
  // и он попадает в ссылки приглашений (сценарий RSVP ниже)
  await page.goto(`${ADMIN_URL}/weddings/${SITE_WEDDING.id}`);
  await page.getByLabel('Адрес сайта', { exact: true }).fill(DOLCE_LIVE_URL);
  await page.getByRole('button', { name: 'Сохранить адрес сайта' }).click();
  await expect(page.getByText(`Адрес сайта: ${DOLCE_LIVE_URL}`)).toBeVisible();

  await page.goto(SITE_PAGE(SITE_WEDDING.id));
  await page.getByRole('button', { name: 'Создать сайт' }).click();
  await expect(page.getByRole('heading', { name: 'Приветствие' })).toBeVisible();
  const addresses = page.getByRole('region', { name: 'Адреса' });
  await expect(
    addresses.getByRole('listitem').filter({ hasText: new URL(DOLCE_LIVE_URL).host }),
  ).toContainText('основной');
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
    await page.getByRole('textbox', { name: /^Адрес/ }).fill('Набережная, 1');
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

  expect(errors).toEqual([]);
});

// ---- RSVP на сайте (план rsvp-site) ----

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

// снимок окна — после анимации открытия, иначе окно выходит полупрозрачным
async function settledScreenshot(page: Page, path: string) {
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== 'running'),
  );
  await page.screenshot({ path });
}

async function expectNoSidewaysScroll(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
}

test('RSVP: гость отвечает на главной по ссылке, пара — из админки после срока, история', async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin: ADMIN_URL,
  });
  await openSite(page, COUPLE_EMAIL);
  const wedding = `${ADMIN_URL}/weddings/${SITE_WEDDING.id}`;

  const link = await test.step('семья и приглашение', async () => {
    await page.goto(`${wedding}/guests`);
    await button(page, 'Добавить семью').click();
    const person = (number: number) => page.getByRole('group', { name: `Гость ${number}` });
    await person(1).getByLabel('Имя').fill('Ольга');
    await person(2).getByLabel('Имя').fill('Пётр');
    await page.getByLabel('Название семьи').fill('Беловы');
    await page.getByRole('dialog').getByRole('button', { name: 'Добавить', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Беловы' })).toBeVisible();

    await page.goto(`${wedding}/invitations`);
    await button(page, 'Создать приглашения для всех семей').click();
    await button(page, 'Скопировать ссылку: Беловы').click();
    await expect(page.getByText('Ссылка скопирована: Беловы')).toBeVisible();
    return page.evaluate(() => navigator.clipboard.readText());
  });
  expect(link).toMatch(new RegExp(`^${DOLCE_LIVE_URL}/invite#[\\w-]{43}$`));

  const guestContext = await browser.newContext({
    locale: 'ru-RU',
    viewport: { width: 375, height: 800 },
  });
  const guest = await guestContext.newPage();
  const guestErrors = collectErrors(guest);
  const family = (name: string) => guest.locator('#rsvp').getByRole('group', { name });

  await test.step('гость открывает ссылку: главная с блоком своей семьи', async () => {
    // один переход: повторный goto на тот же путь с другим фрагментом страницу не перезагружает
    await guest.goto(link);
    await expect(guest.getByText('Беловы, мы ждём вас!')).toBeVisible({ timeout: 15_000 });
    // язык браузера — основной язык свадьбы: адрес без языка, как у `/`; токена в адресе нет
    await expect(guest).toHaveURL(`${DOLCE_LIVE_URL}/invite`);
    await expect(guest.getByRole('heading', { level: 1 })).toHaveText(/Анна\s*и Пётр/);
    await expect(guest.locator('#rsvp')).toBeInViewport();
  });

  await test.step('гость отвечает и правит ответ', async () => {
    await family('Ольга').getByRole('radio', { name: 'С радостью!' }).check();
    await family('Пётр').getByRole('radio', { name: 'С радостью!' }).check();
    await guest.getByRole('button', { name: /Подтвердить присутствие/ }).click();
    await expect(guest.getByRole('heading', { name: 'Спасибо, ответ сохранён' })).toBeVisible();

    await guest.getByRole('button', { name: 'Изменить ответ' }).click();
    await family('Пётр').getByRole('radio', { name: 'Не получится' }).check();
    await guest.getByRole('button', { name: /Подтвердить присутствие/ }).click();
    await expect(guest.getByRole('heading', { name: 'Спасибо, ответ сохранён' })).toBeVisible();
    await expect(guest.locator('#rsvp li').filter({ hasText: 'Пётр' })).toContainText(
      'Не получится',
    );
  });

  await test.step('после перезагрузки ответ виден; ширина 320, 375 и 1280 без прокрутки вбок', async () => {
    for (const width of [320, 375, 1280]) {
      await guest.setViewportSize({ width, height: 800 });
      await guest.reload();
      await expect(guest.getByRole('heading', { name: 'Спасибо, ответ сохранён' })).toBeVisible();
      await expectNoSidewaysScroll(guest);
    }
  });

  await test.step('без личной ссылки блок подсказывает, где ответить', async () => {
    const stranger = await browser.newContext({ locale: 'ru-RU' });
    const strangerPage = await stranger.newPage();
    await strangerPage.goto(`${DOLCE_LIVE_URL}/ru#rsvp`);
    await expect(
      strangerPage.getByText('Ответить можно по личной ссылке из приглашения.'),
    ).toBeVisible();
    await stranger.close();
  });

  await test.step('срок ответа прошёл: гость только смотрит ответ', async () => {
    await page.goto(wedding);
    await page.getByLabel('Срок ответа гостей').fill('2026-01-10T12:00');
    await button(page, 'Сохранить').click();
    await expect(page.getByRole('status').filter({ hasText: 'Сохранено' })).toBeVisible();

    await guest.reload();
    await expect(guest.locator('#rsvp').getByRole('note')).toContainText('Срок ответа прошёл');
    await expect(guest.getByRole('button', { name: 'Изменить ответ' })).toHaveCount(0);
  });

  await test.step('пара отвечает за гостей после срока', async () => {
    await page.goto(`${wedding}/responses`);
    await button(page, 'Изменить ответ: Беловы').click();
    const dialog = page.getByRole('dialog', { name: 'Изменить ответ' });
    await expect(dialog.getByText('Срок ответа прошёл, гости ответ уже не меняют.')).toBeVisible();
    await settledScreenshot(page, testInfo.outputPath('admin-rsvp-answer-desktop.png'));
    await dialog
      .getByRole('group', { name: 'Пётр' })
      .getByRole('radio', { name: 'Придёт', exact: true })
      .check();
    await dialog.getByRole('button', { name: 'Сохранить ответ' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('listitem').filter({ hasText: /^Пётр:/ })).toHaveText(
      'Пётр: придёт',
    );

    await guest.reload();
    await expect(guest.locator('#rsvp li').filter({ hasText: 'Пётр' })).toContainText(
      'С радостью!',
    );
  });

  await test.step('история: правки гостя и пары с автором', async () => {
    await button(page, 'История: Беловы').click();
    const versions = page
      .getByRole('dialog', { name: 'История ответа' })
      .getByRole('list', { name: 'Версии ответа' })
      .locator(':scope > li');
    await expect(versions).toHaveCount(3);
    await expect(versions.nth(0)).toContainText(COUPLE_EMAIL);
    await expect(versions.nth(0)).toContainText('Пётр: не придёт → придёт');
    await expect(versions.nth(1)).toContainText('Гость по ссылке');
    await expect(versions.nth(1)).toContainText('Пётр: придёт → не придёт');
    await expect(versions.nth(2)).toContainText('Первый ответ:');
    await settledScreenshot(page, testInfo.outputPath('admin-rsvp-history-desktop.png'));
    await page.keyboard.press('Escape');

    // телефон: оба окна помещаются по ширине
    await page.setViewportSize({ width: 375, height: 812 });
    await button(page, 'История: Беловы').click();
    await expect(page.getByRole('dialog', { name: 'История ответа' })).toBeVisible();
    await settledScreenshot(page, testInfo.outputPath('admin-rsvp-history-phone.png'));
    await page.keyboard.press('Escape');
    await button(page, 'Изменить ответ: Беловы').click();
    await expect(page.getByRole('dialog', { name: 'Изменить ответ' })).toBeVisible();
    await settledScreenshot(page, testInfo.outputPath('admin-rsvp-answer-phone.png'));
    await expectNoSidewaysScroll(page);
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  await test.step('снятие с публикации возвращает заглушку', async () => {
    await page.goto(`${wedding}/site`);
    await page.getByRole('button', { name: 'Снять с публикации' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Снять с публикации' }).click();
    await expect(page.getByText('Снят с публикации')).toBeVisible();
    const site = await page.context().newPage();
    await expect
      .poll(async () => {
        await site.goto(`${DOLCE_LIVE_URL}/ru`);
        return site.getByRole('heading', { level: 1 }).textContent();
      })
      .toBe('Сайт скоро откроется');
    await site.close();
  });

  await guestContext.close();
  expect(errors).toEqual([]);
  expect(guestErrors).toEqual([]);
});
