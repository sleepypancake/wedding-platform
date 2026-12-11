import { readFileSync } from 'node:fs';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { ADMIN_URL, SITE_URL } from '../playwright.config';
import { ADMIN_EMAIL, INVITE_WEDDING, PASSWORD } from './accounts';
import { collectErrors, signIn } from './helpers';

const PHONE = { width: 375, height: 740 };

const button = (page: Page | Locator, name: string) =>
  page.getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');

async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
}

// Доходит до элемента клавишей Tab: проверяет, что он достижим без мыши
async function tabTo(page: Page, target: Locator): Promise<void> {
  await target.waitFor();
  for (let step = 0; step < 40; step += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error('Элемент недостижим с клавиатуры');
}

async function openWedding(page: Page, email: string, password = PASSWORD): Promise<void> {
  await page.goto(ADMIN_URL);
  await signIn(page, password, email);
  await page.getByRole('link', { name: INVITE_WEDDING.name }).click();
}

async function guestPage(browser: Browser, viewport?: { width: number; height: number }) {
  const context = await browser.newContext({
    locale: 'ru-RU',
    viewport: viewport ?? { width: 1280, height: 720 },
  });
  return { context, page: await context.newPage() };
}

// Сценарий общий: пара ведёт одну свадьбу от анкеты до ответов, гость работает по ссылке
test('пара создаёт приглашение → гость отвечает по ссылке → админка показывает ответ → отзыв', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);

  // администратор платформы: адрес сайта и языки
  await page.goto(ADMIN_URL);
  await signIn(page, PASSWORD, ADMIN_EMAIL);
  await page.getByRole('link', { name: INVITE_WEDDING.name }).click();
  await page.getByLabel('Адрес сайта', { exact: true }).fill(SITE_URL);
  await button(page, 'Сохранить адрес сайта').click();
  await expect(page.getByText(`Адрес сайта: ${SITE_URL}`)).toBeVisible();
  // у свадьбы без сайта языки — кодами из полного списка (блок «Языки сайта»)
  const languages = page.getByRole('region', { name: 'Языки сайта' });
  await languages.getByLabel('Коды языков').fill('ru, en');
  await button(languages, 'Сохранить языки').click();
  await expect(
    page.getByText(/Языки сайта: Русский \(ru\) — основной, Английский \(en\)/),
  ).toBeVisible();

  // пара: анкета, семьи, приглашения
  const couple = await browser.newContext({ timezoneId: 'America/New_York' });
  await couple.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ADMIN_URL });
  const admin = await couple.newPage();
  const adminErrors = collectErrors(admin);
  await openWedding(admin, 'e2e-couple@example.test');

  await admin.getByRole('link', { name: 'Анкета' }).click();
  await button(admin, 'Добавить вопрос').click();
  await admin.getByLabel('Тип ответа').selectOption('SINGLE_CHOICE');
  await admin.getByLabel('Кто отвечает').selectOption('GUEST');
  await admin.getByLabel('Вопрос, Русский (ru) — основной').fill('Что вы пьёте?');
  await admin.getByLabel('Вопрос, Английский (en)').fill('What do you drink?');
  await admin.getByRole('checkbox', { name: 'Обязательный вопрос' }).check();
  await button(admin, 'Добавить вариант').click();
  await button(admin, 'Добавить вариант').click();
  await admin.getByLabel('Вариант 1, Русский (ru)').fill('Вино');
  await admin.getByLabel('Вариант 1, Английский (en)').fill('Wine');
  await admin.getByLabel('Вариант 2, Русский (ru)').fill('Сок');
  await admin.getByLabel('Вариант 2, Английский (en)').fill('Juice');
  await dialog(admin).getByRole('button', { name: 'Добавить', exact: true }).click();
  await expect(admin.getByRole('heading', { name: 'Что вы пьёте?' })).toBeVisible();

  await admin.getByRole('link', { name: 'Гости' }).click();
  for (const [family, first, second] of [
    ['Ивановы', 'Иван', 'Мария'],
    ['Smith', 'John', 'Jane'],
  ] as const) {
    await button(admin, 'Добавить семью').click();
    const person = (number: number) => admin.getByRole('group', { name: `Гость ${number}` });
    await person(1).getByLabel('Имя').fill(first);
    await person(2).getByLabel('Имя').fill(second);
    await admin.getByLabel('Название семьи').fill(family);
    await dialog(admin).getByRole('button', { name: 'Добавить', exact: true }).click();
    await expect(admin.getByRole('heading', { name: family })).toBeVisible();
  }

  await admin.getByRole('link', { name: 'Приглашения' }).click();
  await button(admin, 'Создать приглашения для всех семей').click();
  await expect(admin.getByRole('heading', { name: 'Ивановы' })).toBeVisible();
  await expect(button(admin, 'Создать приглашения для всех семей')).toHaveCount(0);
  await admin.getByRole('combobox', { name: 'Язык приглашения: Smith' }).selectOption('en');

  const copyLink = async (family: string) => {
    await button(admin, `Скопировать ссылку: ${family}`).click();
    await expect(admin.getByText(`Ссылка скопирована: ${family}`)).toBeVisible();
    return admin.evaluate(() => navigator.clipboard.readText());
  };
  const ivanovLink = await copyLink('Ивановы');
  // ссылка сразу показывает выбранный язык; без выбора языка в пути нет
  const smithLink = await copyLink('Smith');
  expect(ivanovLink).toMatch(new RegExp(`^${SITE_URL}/invite#[\\w-]{43}$`));
  expect(smithLink).toMatch(new RegExp(`^${SITE_URL}/en/invite#[\\w-]{43}$`));
  await button(admin, 'Отметить отправленным: Ивановы').click();
  await expect(admin.getByText('Отмечено как отправленное')).toBeVisible();

  // гость Ивановых: телефон, язык браузера — русский
  const guest = await guestPage(browser, PHONE);
  const requested: string[] = [];
  guest.page.on('request', (request) => requested.push(request.url()));
  const guestErrors = collectErrors(guest.page);
  const token = ivanovLink.split('#')[1]!;
  await guest.page.goto(ivanovLink);

  // адрес без языка получил язык, токена в адресе нет
  await expect(guest.page.getByText('Здравствуйте, Ивановы!')).toBeVisible();
  await expect(guest.page).toHaveURL(`${SITE_URL}/ru/invite`);
  await expect(guest.page.locator('html')).toHaveAttribute('lang', 'ru');
  await expectNoSidewaysScroll(guest.page);

  // отправка без выбора: ошибка объявлена, фокус на ней, ничего не ушло
  await button(guest.page, 'Отправить ответ').click();
  await expect(guest.page.locator('.invite-summary')).toBeFocused();
  await expect(guest.page.getByText('Выберите, придёт ли гость.')).toHaveCount(2);

  // дальше только клавиатура
  const attend = (name: string, option: string) =>
    guest.page.getByRole('group', { name }).getByRole('radio', { name: option });
  await tabTo(guest.page, attend('Иван', 'Придёт'));
  await guest.page.keyboard.press('Space');
  await tabTo(guest.page, attend('Мария', 'Придёт'));
  await guest.page.keyboard.press('ArrowDown');
  await expect(attend('Мария', 'Не сможет прийти')).toBeChecked();
  const drink = guest.page.getByRole('group', { name: /Что вы пьёте\?/ }).getByRole('radio', {
    name: 'Вино',
  });
  await tabTo(guest.page, drink);
  await guest.page.keyboard.press('Space');
  await tabTo(guest.page, button(guest.page, 'Отправить ответ'));
  await guest.page.keyboard.press('Enter');

  const saved = guest.page.getByRole('heading', { name: 'Ответ сохранён' });
  await expect(saved).toBeFocused();
  await expectNoSidewaysScroll(guest.page);

  // после перезагрузки токен берётся из вкладки: ответ на месте
  await guest.page.reload();
  await expect(saved).toBeVisible();
  await expect(guest.page.getByText('Иван: Придёт')).toBeVisible();

  // правка ответа
  await button(guest.page, 'Изменить ответ').click();
  await expect(attend('Иван', 'Придёт')).toBeChecked();
  await attend('Мария', 'Придёт').check();
  await guest.page
    .getByRole('group', { name: /Что вы пьёте\?/ })
    .filter({ hasText: 'Мария' })
    .getByRole('radio', { name: 'Сок' })
    .check();
  await button(guest.page, 'Отправить ответ').click();
  await expect(saved).toBeVisible();
  await expect(guest.page.getByText('Мария: Придёт')).toBeVisible();

  // токен не попадал в адреса запросов, а ошибок в консоли не было
  expect(requested.filter((url) => url.includes(token))).toEqual([]);
  expect(guestErrors).toEqual([]);

  // админка видит ответ
  await admin.getByRole('link', { name: 'Ответы' }).click();
  const family = admin
    .getByRole('heading', { name: 'Ивановы' })
    .locator('xpath=ancestor::*[@data-slot="card"]');
  await expect(family).toContainText('Иван: придёт');
  await expect(family).toContainText('Мария: придёт');
  await expect(
    family.getByText('Что вы пьёте? — Иван').locator('xpath=following-sibling::dd'),
  ).toHaveText('Вино');
  await expect(
    family.getByText('Что вы пьёте? — Мария').locator('xpath=following-sibling::dd'),
  ).toHaveText('Сок');
  await expect(admin.getByLabel('Сводка')).toContainText('Придут');

  // выгрузка ответов: ответы гостей в файле, ссылок и токенов приглашений нет
  const answersDownload = admin.waitForEvent('download');
  await button(admin, 'Выгрузить').click();
  await dialog(admin).getByRole('radio', { name: /CSV/ }).check();
  await dialog(admin).getByRole('button', { name: 'Скачать', exact: true }).click();
  const answersFile = await answersDownload;
  expect(answersFile.suggestedFilename()).toMatch(/Ответы — \d{4}-\d{2}-\d{2}\.csv$/);
  const answersCsv = readFileSync(await answersFile.path(), 'utf8');
  expect(answersCsv).toMatch(/Ивановы;Иван[^;]*;[^;]*;придёт/);
  expect(answersCsv).toMatch(/Ивановы;Мария[^;]*;[^;]*;придёт/);
  expect(answersCsv).toContain('Вино');
  expect(answersCsv).toContain('Сок');
  expect(answersCsv).not.toContain(token);
  expect(answersCsv).not.toContain('http');
  await admin.getByLabel('Показать').selectOption('pending');
  await expect(admin.getByRole('heading', { name: 'Smith' })).toBeVisible();
  await expect(admin.getByRole('heading', { name: 'Ивановы' })).toHaveCount(0);

  // отзыв: ссылка перестаёт работать, восстановление возвращает её
  await admin.getByRole('link', { name: 'Приглашения' }).click();
  await button(admin, 'Отозвать: Ивановы').click();
  await dialog(admin).getByRole('button', { name: 'Отозвать', exact: true }).click();
  await expect(button(admin, 'Восстановить: Ивановы')).toBeVisible();
  await guest.page.reload();
  await expect(guest.page.getByRole('heading', { name: 'Ссылка не работает' })).toBeVisible();

  await button(admin, 'Восстановить: Ивановы').click();
  await expect(button(admin, 'Скопировать ссылку: Ивановы')).toBeVisible();
  // страница забыла мёртвый токен, гость открывает ссылку из сообщения заново
  await guest.page.reload();
  await expect(guest.page.getByRole('heading', { name: 'Ссылка не работает' })).toBeVisible();
  await guest.page.goto(ivanovLink);
  await expect(guest.page.getByText('Здравствуйте, Ивановы!')).toBeVisible();
  await expect(saved).toBeVisible();
  await guest.context.close();

  // гость Smith: язык из ссылки важнее языка браузера, свой выбор важнее ссылки
  const smith = await guestPage(browser);
  await smith.page.goto(smithLink);
  await expect(smith.page.getByText('Hello, Smith!')).toBeVisible();
  await expect(smith.page).toHaveURL(`${SITE_URL}/en/invite`);
  await expect(smith.page.locator('html')).toHaveAttribute('lang', 'en');
  await smith.page.getByRole('button', { name: 'Русский' }).click();
  await expect(smith.page.getByText('Здравствуйте, Smith!')).toBeVisible();
  await smith.page.reload();
  await expect(smith.page.getByText('Здравствуйте, Smith!')).toBeVisible();
  await expect(smith.page).toHaveURL(`${SITE_URL}/ru/invite`);
  await smith.context.close();

  // чужой токен ничем не отличается от отозванного
  const stranger = await guestPage(browser);
  await stranger.page.goto(`${SITE_URL}/ru/invite#${'A'.repeat(43)}`);
  await expect(stranger.page.getByRole('heading', { name: 'Ссылка не работает' })).toBeVisible();
  await stranger.context.close();

  expect(adminErrors).toEqual([]);
  await couple.close();
});

test('без токена в адресе страница приглашения сразу говорит, что ссылка не работает', async ({
  browser,
}) => {
  const { context, page } = await guestPage(browser);

  await page.goto(`${SITE_URL}/ru/invite`);

  await expect(page.getByRole('heading', { name: 'Ссылка не работает' })).toBeVisible();
  await context.close();
});
