import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { ADMIN_URL, DOLCE_HOSTS_URL } from '../playwright.config';
import { DOMAIN_WEDDINGS, DOMAINS_ADMIN_EMAIL, DOMAINS_COUPLE_EMAIL } from './accounts';
import { collectErrors, signIn } from './helpers';

// Адреса сайтов (план site-domains): один сервер dolce-vita без WEDDING_ID показывает каждой
// свадьбе свой сайт по адресу запроса. Домен платформы в e2e — localhost:3104, поэтому адреса
// *.localhost проверяются без DNS. Сценарии идут по порядку: у каждой роли — один вход.

test.describe.configure({ mode: 'serial' });
// язык браузера — русский: «Сайт не найден» выбирает язык по Accept-Language
test.use({ locale: 'ru-RU' });

const [ANNA, VERA] = DOMAIN_WEDDINGS;
const { port } = new URL(DOLCE_HOSTS_URL);
const address = (host: string, path = '') => `http://${host}${path}`;
// поддомены платформы создаются вместе с сайтом; свой адрес добавляет администратор. Свой
// адрес — не поддомен платформы (там одна метка перед доменом), иначе он проверен сразу
const ANNA_SUBDOMAIN = `${ANNA.slug}.localhost:${port}`;
const ANNA_OWN = `www.anna-mark.localhost:${port}`;
const VERA_SUBDOMAIN = `${VERA.slug}.localhost:${port}`;
const OWN_PATTERN = ANNA_OWN.replaceAll('.', '\\.');

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

// Запрос к API через админку: тот же адрес и сессия, что у вошедшего пользователя
async function api<T>(page: Page, method: string, path: string, data?: unknown): Promise<T> {
  const response = await page.request.fetch(`${ADMIN_URL}/api${path}`, { method, data });
  expect(response.ok(), `${method} ${path}: ${response.status()}`).toBe(true);
  return (await response.json().catch(() => null)) as T;
}

// Сайт с обязательными разделами на русском — этого хватает для публикации
async function publishSite(page: Page, weddingId: string, names: [string, string]) {
  const base = `/weddings/${weddingId}/website`;
  const site = await api<{ sections: { key: string; version: number }[] }>(page, 'POST', base, {
    frontendKey: 'dolce-vita',
  });
  const save = (key: string, body: { content?: object; translations: object }) =>
    api(page, 'PUT', `${base}/sections/${key}`, {
      version: site.sections.find((section) => section.key === key)!.version,
      content: {},
      ...body,
    });
  const event = randomUUID();
  const point = randomUUID();
  await save('welcome', { translations: { ru: { nameFirst: names[0], nameSecond: names[1] } } });
  await save('schedule', {
    content: { events: [{ id: event, time: '16:00', illustration: 'rings' }] },
    translations: { ru: { events: { [event]: { title: 'Церемония' } } } },
  });
  await save('location', {
    content: { points: [{ id: point }] },
    translations: { ru: { points: { [point]: { name: 'Сад у озера' } } } },
  });
  await api(page, 'POST', `${base}/publish`);
}

let invitationId = '';
let inviteLink = '';

test('администратор подключает свой адрес и после проверки делает его основным', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto(ADMIN_URL);
  await signIn(page, undefined, DOMAINS_ADMIN_EMAIL);
  await expect(page.getByText(DOMAINS_ADMIN_EMAIL)).toBeVisible();

  await test.step('два сайта и приглашение семье первой свадьбы', async () => {
    await publishSite(page, ANNA.id, ['Анна', 'Марк']);
    await publishSite(page, VERA.id, ['Вера', 'Лев']);
    const household = await api<{ id: string }>(page, 'POST', `/weddings/${ANNA.id}/households`, {
      name: 'Беловы',
      guests: [{ firstName: 'Ольга' }],
    });
    const [invitation] = await api<{ id: string }[]>(
      page,
      'POST',
      `/weddings/${ANNA.id}/invitations`,
      { householdId: household.id },
    );
    invitationId = invitation!.id;
  });

  const addresses = page.getByRole('region', { name: 'Адреса' });
  const row = (host: string) => addresses.getByRole('listitem').filter({ hasText: host });

  await test.step('поддомен платформы — основной адрес нового сайта', async () => {
    await page.goto(`${ADMIN_URL}/weddings/${ANNA.id}/site`);
    await expect(row(ANNA_SUBDOMAIN)).toContainText('основной');
    await expect(row(ANNA_SUBDOMAIN)).toContainText('поддомен платформы');
  });

  await test.step('свой адрес: добавить, проверить, сделать основным', async () => {
    await addresses.getByLabel('Свой домен').fill(ANNA_OWN);
    await button(page, 'Добавить адрес').click();
    await expect(row(ANNA_OWN)).toContainText('ждёт проверки');

    await button(page, `Проверить: ${ANNA_OWN}`).click();
    await expect(row(ANNA_OWN).getByRole('status')).toHaveText(/Адрес проверен/);

    await button(page, `Сделать основным: ${ANNA_OWN}`).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('старые продолжат работать');
    await dialog.getByRole('button', { name: 'Сделать основным' }).click();
    await expect(row(ANNA_OWN)).toContainText('основной');
    await expect(row(ANNA_SUBDOMAIN)).not.toContainText('основной');
  });

  await test.step('ссылка приглашения ведёт на новый основной адрес', async () => {
    const { url } = await api<{ url: string }>(
      page,
      'GET',
      `/weddings/${ANNA.id}/invitations/${invitationId}/link`,
    );
    expect(url).toMatch(new RegExp(`^http://${OWN_PATTERN}/invite#[\\w-]{43}$`));
    inviteLink = url;
  });

  expect(errors).toEqual([]);
});

test('один сервер сайтов показывает каждой свадьбе свой сайт', async ({ page }) => {
  await test.step('свой адрес первой свадьбы и поддомен второй', async () => {
    await page.goto(address(ANNA_OWN, '/ru'));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Анна\s*и Марк/);
    await page.goto(address(VERA_SUBDOMAIN, '/ru'));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Вера\s*и Лев/);
  });

  await test.step('неосновной адрес переводит на основной с тем же путём', async () => {
    const response = await page.goto(address(ANNA_SUBDOMAIN, '/ru?from=e2e'));
    await expect(page).toHaveURL(address(ANNA_OWN, '/ru?from=e2e'));
    const redirect = await response!.request().redirectedFrom()!.response();
    expect(redirect!.status()).toBe(308);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Анна\s*и Марк/);
  });

  await test.step('неизвестный адрес — «Сайт не найден»', async () => {
    const response = await page.goto(address(`e2e-unknown.localhost:${port}`, '/ru'));
    expect(response!.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Сайт не найден');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });
});

test('ссылка приглашения одной свадьбы на адресе другой не открывает семью', async ({
  browser,
}) => {
  const token = inviteLink.split('#')[1];
  expect(token).toBeTruthy();

  const stranger = await browser.newContext({ locale: 'ru-RU' });
  const wrong = await stranger.newPage();
  await wrong.goto(address(VERA_SUBDOMAIN, `/invite#${token}`));
  await expect(wrong.getByText('Ссылка не работает')).toBeVisible({ timeout: 15_000 });
  await expect(wrong.getByText('Беловы, мы ждём вас!')).toHaveCount(0);
  await stranger.close();

  const guest = await browser.newContext({ locale: 'ru-RU' });
  const right = await guest.newPage();
  await right.goto(inviteLink);
  await expect(right.getByText('Беловы, мы ждём вас!')).toBeVisible({ timeout: 15_000 });
  await guest.close();
});

test('пара включает язык сайта — ссылка приглашения получает язык', async ({ page }) => {
  const errors = collectErrors(page);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin: ADMIN_URL,
  });
  await page.goto(ADMIN_URL);
  await signIn(page, undefined, DOMAINS_COUPLE_EMAIL);
  await expect(page.getByText(DOMAINS_COUPLE_EMAIL)).toBeVisible();

  await page.goto(`${ADMIN_URL}/weddings/${ANNA.id}`);
  const languages = page.getByRole('region', { name: 'Языки сайта' });
  // у сайта — только языки его дизайна
  await expect(languages.getByRole('checkbox')).toHaveCount(3);
  await languages.getByRole('checkbox', { name: 'Английский (en)' }).check();
  await languages.getByRole('button', { name: 'Сохранить языки' }).click();
  await expect(languages.getByRole('status')).toHaveText('Сохранено');

  await page.goto(`${ADMIN_URL}/weddings/${ANNA.id}/invitations`);
  await page.getByRole('combobox', { name: 'Язык приглашения: Беловы' }).selectOption('en');
  await button(page, 'Скопировать ссылку: Беловы').click();
  await expect(page.getByText('Ссылка скопирована: Беловы')).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(new RegExp(`^http://${OWN_PATTERN}/en/invite#[\\w-]{43}$`));

  expect(errors).toEqual([]);
});
