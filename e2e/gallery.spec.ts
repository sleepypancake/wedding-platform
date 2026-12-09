import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { ADMIN_URL, SITE_URL } from '../playwright.config';
import { ADMIN_EMAIL, COUPLE_EMAIL, GALLERY_WEDDING, PASSWORD } from './accounts';
import { collectErrors, signIn, solidPng } from './helpers';

const PHONE = { width: 375, height: 740 };
const ALBUM_PASSWORD = 'e2e-album-secret';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');
const png = (name: string, color: [number, number, number]) => ({
  name,
  mimeType: 'image/png',
  buffer: solidPng(120, 80, color),
});

async function openGallery(page: Page, email: string): Promise<void> {
  await page.goto(ADMIN_URL);
  await signIn(page, PASSWORD, email);
  await page.getByRole('link', { name: GALLERY_WEDDING.name }).click();
  await page.getByRole('link', { name: /^Фото/ }).click();
}

async function createAlbum(
  page: Page,
  name: string,
  { visibility, password }: { visibility?: string; password?: string } = {},
): Promise<void> {
  await button(page, 'Создать альбом').click();
  await page.getByLabel('Название', { exact: true }).fill(name);
  if (visibility) await page.getByLabel('Кто видит альбом').selectOption(visibility);
  if (password) await page.getByLabel('Пароль (необязательно)').fill(password);
  await dialog(page).getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.getByRole('link', { name, exact: true })).toBeVisible();
}

async function uploadToAlbum(page: Page, name: string, files: ReturnType<typeof png>[]) {
  await page.getByRole('link', { name, exact: true }).click();
  await page.getByLabel('Загрузить фото').setInputFiles(files);
  await expect(page.getByText(`Загружено фото: ${files.length}`)).toBeVisible();
  await expect(page.getByAltText(`Фото ${files.length}`)).toBeVisible();
  await page.getByRole('link', { name: '← Все альбомы' }).click();
}

// Доходит до элемента клавишей Tab: проверяет, что он достижим без мыши
async function tabTo(page: Page, target: Locator): Promise<void> {
  await target.waitFor();
  for (let step = 0; step < 60; step += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error('Элемент недостижим с клавиатуры');
}

async function guestPage(browser: Browser) {
  const context = await browser.newContext({ locale: 'ru-RU', viewport: PHONE });
  return { context, page: await context.newPage() };
}

async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
}

// Миниатюра действительно загрузилась через сайт (а не пустой квадрат)
async function expectLoaded(image: Locator): Promise<void> {
  await expect
    .poll(() =>
      image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0),
    )
    .toBe(true);
}

// Сценарии идут по порядку на одной свадьбе: каждый опирается на то, что сделал предыдущий
test.describe.serial('галерея', () => {
  let invitationLink = '';

  test('пара создаёт альбом и загружает фото → гость открывает галерею и листает с клавиатуры', async ({
    browser,
  }) => {
    test.setTimeout(120_000);

    // администратор платформы включает модули: пара сама этого не делает (ADR-04)
    const adminContext = await browser.newContext();
    const admin = await adminContext.newPage();
    await openGallery(admin, ADMIN_EMAIL);
    await button(admin, 'Включить: Галерея').click();
    await button(admin, 'Включить: Фото от гостей').click();
    await expect(admin.getByText('Галерея: включено')).toBeVisible();
    await expect(admin.getByText('Фото от гостей: включено')).toBeVisible();

    // пара: альбом, два фото
    const coupleContext = await browser.newContext();
    const couple = await coupleContext.newPage();
    const coupleErrors = collectErrors(couple);
    await openGallery(couple, COUPLE_EMAIL);
    await expect(couple.getByText('Включает администратор платформы')).toHaveCount(0);
    await createAlbum(couple, 'Церемония');
    await uploadToAlbum(couple, 'Церемония', [
      png('a.png', [200, 40, 40]),
      png('b.png', [40, 40, 200]),
    ]);
    await expect(couple.getByText('фото: 2')).toBeVisible();
    expect(coupleErrors).toEqual([]);

    // гость без ссылки: только открытый альбом
    const guest = await guestPage(browser);
    const guestErrors = collectErrors(guest.page);
    await guest.page.goto(`${SITE_URL}/gallery`);
    await expect(guest.page).toHaveURL(`${SITE_URL}/ru/gallery`);
    await expect(guest.page.getByRole('heading', { name: 'Церемония' })).toBeVisible();
    await expectNoSidewaysScroll(guest.page);

    const grid = guest.page.getByRole('list', { name: 'Фотографии альбома' });
    await expect(grid.getByRole('listitem')).toHaveCount(2);
    await expectLoaded(grid.locator('img').first());
    // ленивая загрузка и известные размеры: вёрстка не прыгает
    await expect(grid.locator('img').first()).toHaveAttribute('loading', 'lazy');
    await expect(grid.locator('img').first()).toHaveAttribute('width', '120');

    // дальше только клавиатура: открыть, листать, закрыть, фокус возвращается на миниатюру
    const first = button(guest.page, 'Открыть фото 1 из 2');
    await tabTo(guest.page, first);
    await guest.page.keyboard.press('Enter');
    const viewer = guest.page.getByRole('dialog', { name: 'Просмотр фотографии' });
    await expect(viewer).toBeVisible();
    await expect(viewer.getByRole('button', { name: 'Закрыть', exact: true })).toBeFocused();
    await expectLoaded(viewer.getByRole('img'));
    await expect(viewer.getByRole('img')).toHaveAttribute('alt', 'Фото 1 из 2');
    await guest.page.keyboard.press('ArrowRight');
    await expect(viewer.getByRole('img')).toHaveAttribute('alt', 'Фото 2 из 2');
    await expect(
      viewer.getByRole('button', { name: 'Следующее фото', exact: true }),
    ).toBeDisabled();
    await guest.page.keyboard.press('ArrowLeft');
    await expect(viewer.getByRole('img')).toHaveAttribute('alt', 'Фото 1 из 2');
    // Tab не уходит на страницу под окном
    for (let step = 0; step < 6; step += 1) await guest.page.keyboard.press('Tab');
    expect(await viewer.evaluate((element) => element.contains(document.activeElement))).toBe(true);
    await guest.page.keyboard.press('Escape');
    await expect(viewer).toHaveCount(0);
    await expect(first).toBeFocused();

    // оригинал гостю не выдаётся: в ссылках на фото нет варианта original
    const sources = await guest.page
      .locator('img')
      .evaluateAll((images) => images.map((image) => (image as HTMLImageElement).src));
    expect(sources.filter((source) => source.includes('/original'))).toEqual([]);
    expect(guestErrors).toEqual([]);
  });

  test('альбом с паролем и альбом «только по приглашению»', async ({ browser }) => {
    test.setTimeout(150_000);

    // администратор платформы задаёт адрес сайта, чтобы пара могла скопировать ссылку приглашения
    const adminContext = await browser.newContext();
    const admin = await adminContext.newPage();
    await admin.goto(ADMIN_URL);
    await signIn(admin, PASSWORD, ADMIN_EMAIL);
    await admin.getByRole('link', { name: GALLERY_WEDDING.name }).click();
    await admin.getByLabel('Адрес сайта', { exact: true }).fill(SITE_URL);
    await button(admin, 'Сохранить адрес и языки сайта').click();
    await expect(admin.getByText(`Адрес сайта: ${SITE_URL}`)).toBeVisible();

    const coupleContext = await browser.newContext();
    await coupleContext.grantPermissions(['clipboard-read', 'clipboard-write'], {
      origin: ADMIN_URL,
    });
    const couple = await coupleContext.newPage();
    await couple.goto(ADMIN_URL);
    await signIn(couple, PASSWORD, COUPLE_EMAIL);
    await couple.getByRole('link', { name: GALLERY_WEDDING.name }).click();

    // семья и приглашение
    await couple.getByRole('link', { name: 'Гости' }).click();
    await button(couple, 'Добавить семью').click();
    await couple.getByRole('group', { name: 'Гость 1' }).getByLabel('Имя').fill('Иван');
    await couple.getByLabel('Название семьи').fill('Петровы');
    await dialog(couple).getByRole('button', { name: 'Добавить', exact: true }).click();
    await expect(couple.getByRole('heading', { name: 'Петровы' })).toBeVisible();
    await couple.getByRole('link', { name: 'Приглашения' }).click();
    await button(couple, 'Создать приглашения для всех семей').click();
    await button(couple, 'Скопировать ссылку: Петровы').click();
    await expect(couple.getByText('Ссылка скопирована: Петровы')).toBeVisible();
    invitationLink = await couple.evaluate(() => navigator.clipboard.readText());
    expect(invitationLink).toMatch(new RegExp(`^${SITE_URL}/invite#[\\w-]{43}$`));

    // два новых альбома с фото
    await couple.getByRole('link', { name: /^Фото/ }).click();
    await createAlbum(couple, 'Закрытый', { password: ALBUM_PASSWORD });
    await uploadToAlbum(couple, 'Закрытый', [png('c.png', [40, 160, 40])]);
    await createAlbum(couple, 'Для семьи', { visibility: 'INVITATION_ONLY' });
    await uploadToAlbum(couple, 'Для семьи', [png('d.png', [160, 160, 40])]);
    await expect(couple.getByText('с паролем')).toBeVisible();
    await expect(couple.getByText('Только по приглашению')).toBeVisible();

    const familyAlbumId = (await couple
      .getByRole('link', { name: 'Для семьи', exact: true })
      .getAttribute('href'))!
      .split('/')
      .pop()!;

    // гость без ссылки: «Для семьи» не видно, а прямой запрос к нему неотличим от «нет такого»
    const guest = await guestPage(browser);
    const guestErrors = collectErrors(guest.page);
    await guest.page.goto(`${SITE_URL}/ru/gallery`);
    await expect(button(guest.page, 'Церемония (2)')).toBeVisible();
    await expect(guest.page.getByRole('button', { name: /Для семьи/ })).toHaveCount(0);
    expect(
      (await guest.page.request.get(`${SITE_URL}/api/gallery/albums/${familyAlbumId}`)).status(),
    ).toBe(404);

    // альбом с паролем: форма, неверный пароль, верный пароль
    await guest.page.getByRole('button', { name: /Закрытый/ }).click();
    await expect(guest.page.getByRole('heading', { name: 'Альбом закрыт паролем' })).toBeFocused();
    await guest.page.getByLabel('Пароль').fill('wrong-secret');
    await button(guest.page, 'Открыть альбом').click();
    await expect(guest.page.getByText(/Пароль не подошёл/)).toBeVisible();
    await expect(guest.page.getByRole('button', { name: /Открыть фото/ })).toHaveCount(0);
    await guest.page.getByLabel('Пароль').fill(ALBUM_PASSWORD);
    await button(guest.page, 'Открыть альбом').click();
    const photo = button(guest.page, 'Открыть фото 1 из 1');
    await expect(photo).toBeVisible();
    await expectLoaded(photo.locator('img'));

    // отметка доступа живёт на вкладке; пароль нигде не хранится
    const stored = await guest.page.evaluate(() =>
      JSON.stringify({ ...sessionStorage, ...localStorage }),
    );
    expect(stored).not.toContain(ALBUM_PASSWORD);
    await guest.page.reload();
    await guest.page.getByRole('button', { name: /Закрытый/ }).click();
    await expect(button(guest.page, 'Открыть фото 1 из 1')).toBeVisible();

    // гость со ссылкой приглашения видит и альбом «только по приглашению»
    const invited = await guestPage(browser);
    const invitedErrors = collectErrors(invited.page);
    await invited.page.goto(`${SITE_URL}/ru/gallery#${invitationLink.split('#')[1]}`);
    await expect(invited.page).toHaveURL(`${SITE_URL}/ru/gallery`);
    await invited.page.getByRole('button', { name: /Для семьи/ }).click();
    const familyPhoto = button(invited.page, 'Открыть фото 1 из 1');
    await expect(familyPhoto).toBeVisible();
    await expectLoaded(familyPhoto.locator('img'));

    // неверный пароль — это ожидаемый 404: сайт не отличает его от «нет такого альбома» (ADR-03)
    expect(guestErrors.filter((message) => !message.includes('status of 404'))).toEqual([]);
    expect(invitedErrors).toEqual([]);
  });

  test('гость загружает фото → пара одобряет → фото появляется у всех', async ({ browser }) => {
    test.setTimeout(150_000);
    expect(invitationLink).not.toBe('');

    // пара выбирает альбом для фото гостей
    const coupleContext = await browser.newContext();
    const couple = await coupleContext.newPage();
    const coupleErrors = collectErrors(couple);
    await openGallery(couple, COUPLE_EMAIL);
    await couple.getByLabel('Альбом для фото от гостей').selectOption({ label: 'Церемония' });
    await expect(couple.getByLabel('Альбом для фото от гостей')).toHaveValue(/.+/);

    // гость: выбирает файлы; подходящий ждёт проверки, неподходящий получает понятную ошибку
    const guest = await guestPage(browser);
    const guestErrors = collectErrors(guest.page);
    await guest.page.goto(`${SITE_URL}/ru/gallery#${invitationLink.split('#')[1]}`);
    await expect(guest.page.getByRole('heading', { name: 'Добавьте свои фото' })).toBeVisible();
    await guest.page
      .getByLabel('Выбрать фото', { exact: true })
      .setInputFiles([
        png('mine.png', [120, 60, 160]),
        { name: 'notes.png', mimeType: 'image/png', buffer: Buffer.from('это не картинка') },
      ]);
    await expect(guest.page.getByText('Подходят только фото JPEG, PNG или WebP.')).toBeVisible();
    await expect(guest.page.getByText('На проверке')).toBeVisible();
    await expect(guest.page.getByText('Можно загрузить ещё: 29')).toBeVisible();
    await expectNoSidewaysScroll(guest.page);

    // пока пара не решила, остальные гостей фото не видят
    const stranger = await guestPage(browser);
    await stranger.page.goto(`${SITE_URL}/ru/gallery`);
    await expect(button(stranger.page, 'Открыть фото 2 из 2')).toBeVisible();
    await expect(button(stranger.page, 'Открыть фото 3 из 3')).toHaveCount(0);

    // пара видит число ждущих и очередь с указанием семьи
    await couple.reload();
    await expect(couple.getByLabel('ждут проверки: 1').first()).toBeVisible();
    await couple.getByRole('link', { name: /Очередь проверки/ }).click();
    await expect(couple.getByText('Ждут проверки: 1')).toBeVisible();
    await expect(couple.getByText(/От гостей: Петровы/)).toBeVisible();
    await expectLoaded(couple.getByAltText('Фото 1'));
    await button(couple, 'Одобрить: Фото 1').click();
    await expect(couple.getByText('Новых фото на проверке нет')).toBeVisible();
    await expect(couple.getByLabel(/ждут проверки/)).toHaveCount(0);

    // теперь фото видно всем, а гость видит, что оно одобрено
    await stranger.page.reload();
    await expect(button(stranger.page, 'Открыть фото 3 из 3')).toBeVisible();
    await expectLoaded(button(stranger.page, 'Открыть фото 3 из 3').locator('img'));
    await guest.page.reload();
    await expect(guest.page.getByText('Показано в альбоме')).toBeVisible();

    // гость может удалить своё фото
    await guest.page.getByRole('button', { name: 'Удалить ваше фото 1' }).click();
    await expect(guest.page.getByText('Фото удалено.')).toBeVisible();
    await stranger.page.reload();
    await expect(button(stranger.page, 'Открыть фото 2 из 2')).toBeVisible();
    await expect(button(stranger.page, 'Открыть фото 3 из 3')).toHaveCount(0);

    expect(coupleErrors).toEqual([]);
    // 422 на загрузку неподходящего файла браузер пишет в консоль: это ожидаемый ответ
    expect(guestErrors.filter((message) => !message.includes('status of 422'))).toEqual([]);
  });
});
