import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { ADMIN_URL } from '../playwright.config';
import { COUPLE_EMAIL, IMPORT_TARGET_WEDDING, IMPORT_WEDDING, PASSWORD } from './accounts';
import { collectErrors, signIn } from './helpers';

const PHONE = { width: 375, height: 740 };

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');

// Только вымышленные данные: настоящих списков гостей в репозитории нет
const HEADER = 'Семья;Имя;Фамилия;Ребёнок;+1;Email;Телефон;Язык;Заметки гостя;Заметки семьи';
const LIST = [
  HEADER,
  'Тестовы;Иван;Тестов;;;family@example.test;+000 00 000-00-01;ru;;Стол у окна',
  'Тестовы;Мария;Тестова;;;;;;Без рыбы;',
  'Тестовы;Саша;Тестов;да;;;;;;',
  ';Анна;Лопатина;;да;test-user@example.test;;;;',
  ';=1+1;Формула;;;;;;;',
  ';;Без имени;;;;;;;',
  ';Олег;Тестов;дп;;;;;;',
].join('\r\n');

const csvFile = (text: string, name = 'гости.csv') => ({
  name,
  mimeType: 'text/csv',
  buffer: Buffer.from(`\uFEFF${text}`, 'utf8'),
});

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

async function openGuests(page: Page, weddingName: string, signedIn = false): Promise<void> {
  await page.goto(ADMIN_URL);
  if (!signedIn) await signIn(page, PASSWORD, COUPLE_EMAIL);
  await page.getByRole('link', { name: weddingName }).click();
  await page.getByRole('link', { name: 'Гости', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Гости', exact: true })).toBeVisible();
}

// файл → колонки → проверка
async function checkFile(page: Page, file: Parameters<Locator['setInputFiles']>[0]) {
  await button(page, 'Импорт').click();
  await dialog(page).getByLabel('Файл со списком гостей').setInputFiles(file);
  await expect(dialog(page).getByRole('heading', { name: 'Что в каких колонках' })).toBeFocused();
  await dialog(page).getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(
    dialog(page).getByRole('heading', { name: 'Проверьте, что добавится' }),
  ).toBeFocused();
}

const summary = (page: Page, label: string) =>
  dialog(page)
    .getByLabel('Итог проверки')
    .getByText(label, { exact: true })
    .locator('xpath=following-sibling::dd');

test('пара загружает список → проверка → добавляет → повторная загрузка ничего не добавляет → выгрузка', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  const errors = collectErrors(page);
  await openGuests(page, IMPORT_WEDDING.name);
  await expect(page.getByText('Гостей пока нет')).toBeVisible();

  // шаблон скачивается и читается тем же импортом
  await button(page, 'Импорт').click();
  const templateDownload = page.waitForEvent('download');
  await button(dialog(page), 'Скачать шаблон CSV').click();
  const template = await templateDownload;
  expect(template.suggestedFilename()).toBe('Шаблон списка гостей.csv');
  const templateText = readFileSync(await template.path(), 'utf8');
  expect(templateText).toContain(HEADER);
  expect(templateText).toContain('example.test');
  await dialog(page).getByRole('button', { name: 'Отмена', exact: true }).click();

  // проверка: числа и строки с ошибками
  await checkFile(page, csvFile(LIST));
  await expect(summary(page, 'Новых семей')).toHaveText('3');
  await expect(summary(page, 'Новых гостей')).toHaveText('5');
  await expect(summary(page, 'Повторов')).toHaveText('0');
  await expect(summary(page, 'Строк с ошибками')).toHaveText('2');
  const errorRows = dialog(page).getByRole('region', { name: 'Строки с ошибками' });
  await expect(errorRows).toContainText('Не указано имя');
  await expect(errorRows).toContainText('«Ребёнок»: не понятно значение «дп»');
  // номера строк — как в файле: заголовок первая строка
  await expect(errorRows.getByRole('row', { name: /^7 Не указано имя/ })).toBeVisible();
  await expect(errorRows.getByRole('row', { name: /^8 «Ребёнок»/ })).toBeVisible();
  // проверка ничего не добавила
  await expect(page.getByText('Гостей пока нет')).toBeVisible();

  // подтверждение
  await button(dialog(page), 'Добавить 5, пропустить 2').click();
  await expect(dialog(page).getByRole('heading', { name: 'Гости добавлены' })).toBeFocused();
  await expect(dialog(page)).toContainText('Добавлено 5 гостей в 3 новых семьи');
  await button(dialog(page), 'Готово').click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByText(/Гостей: 5, из них детей: 1/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Тестовы' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Анна Лопатина' })).toBeVisible();
  // формула осталась обычным именем
  await expect(page.getByRole('heading', { name: '=1+1 Формула' })).toBeVisible();

  // тот же файл ещё раз: все строки — повторы или с ошибками
  await checkFile(page, csvFile(LIST));
  await expect(summary(page, 'Новых гостей')).toHaveText('0');
  await expect(summary(page, 'Повторов')).toHaveText('5');
  await expect(dialog(page)).toContainText('Добавлять нечего');
  await expect(button(dialog(page), 'Добавить 0, пропустить 7')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByText(/Гостей: 5, из них детей: 1/)).toBeVisible();

  // выгрузка CSV: личные данные названы, формула защищена апострофом, телефон цел
  await button(page, 'Выгрузить').click();
  await expect(dialog(page)).toContainText('личные данные гостей');
  await dialog(page).getByRole('radio', { name: /CSV/ }).check();
  const csvDownload = page.waitForEvent('download');
  await button(dialog(page), 'Скачать').click();
  const csv = await csvDownload;
  expect(csv.suggestedFilename()).toMatch(
    new RegExp(`^${IMPORT_WEDDING.name} — Гости — \\d{4}-\\d{2}-\\d{2}\\.csv$`),
  );
  const csvText = readFileSync(await csv.path(), 'utf8');
  expect(csvText).toContain(
    'Тестовы;Иван;Тестов;;;family@example.test;+000 00 000-00-01;ru;;Стол у окна',
  );
  expect(csvText).toContain("'=1+1;Формула");
  expect(csvText).not.toContain('http');

  // выгрузка XLSX сохраняется для загрузки во вторую свадьбу
  await button(page, 'Выгрузить').click();
  const xlsxDownload = page.waitForEvent('download');
  await button(dialog(page), 'Скачать').click();
  const xlsx = await xlsxDownload;
  expect(xlsx.suggestedFilename()).toMatch(/\.xlsx$/);
  const xlsxPath = testInfo.outputPath('гости.xlsx');
  await xlsx.saveAs(xlsxPath);

  expect(errors).toEqual([]);

  // выгрузили и загрузили в другую свадьбу
  await openGuests(page, IMPORT_TARGET_WEDDING.name, true);
  await expect(page.getByText('Гостей пока нет')).toBeVisible();
  await checkFile(page, xlsxPath);
  await expect(summary(page, 'Новых семей')).toHaveText('3');
  await expect(summary(page, 'Новых гостей')).toHaveText('5');
  await expect(summary(page, 'Строк с ошибками')).toHaveText('0');
  await button(dialog(page), 'Добавить 5').click();
  await expect(dialog(page)).toContainText('Добавлено 5 гостей');
  await button(dialog(page), 'Готово').click();
  await expect(page.getByText(/Гостей: 5, из них детей: 1/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Тестовы' })).toBeVisible();
  const family = page
    .getByRole('heading', { name: 'Тестовы' })
    .locator('xpath=ancestor::*[@data-slot="card"]');
  await expect(family).toContainText('+000 00 000-00-01');
  await expect(family).toContainText('Без рыбы');
  await expect(family).toContainText('Саша Тестов · ребёнок');
  await expect(page.getByRole('heading', { name: 'Анна Лопатина' })).toBeVisible();

  // загрузка выгруженного файла ещё раз не добавляет ничего
  await checkFile(page, xlsxPath);
  await expect(summary(page, 'Новых гостей')).toHaveText('0');
  await expect(summary(page, 'Повторов')).toHaveText('5');
});

test('окно импорта: клавиатура, телефон, понятная ошибка файла', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await openGuests(page, IMPORT_WEDDING.name);

  // с клавиатуры: кнопка → окно → выбор файла
  const open = button(page, 'Импорт');
  await tabTo(page, open);
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toBeVisible();
  await tabTo(page, dialog(page).getByLabel('Файл со списком гостей'));
  await tabTo(page, button(dialog(page), 'Скачать шаблон XLSX'));
  await expectNoSidewaysScroll(page);

  // файл не той формы: ошибка человеческим языком, окно остаётся
  await dialog(page)
    .getByLabel('Файл со списком гостей')
    .setInputFiles({ name: 'список.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') });
  await expect(dialog(page).getByRole('alert')).toContainText('Нужен файл .xlsx или .csv');

  // колонки на телефоне помещаются, Esc закрывает окно
  await dialog(page)
    .getByLabel('Файл со списком гостей')
    .setInputFiles(csvFile(`Имя;Стол\nИван;5\n`));
  await expect(dialog(page).getByLabel('Колонка 2: «Стол»')).toHaveValue('');
  await expect(dialog(page)).toContainText('Не будут загружены колонки: Стол');
  await expectNoSidewaysScroll(page);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
});
