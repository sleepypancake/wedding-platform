import { expect, test, type Page } from '@playwright/test';
import { ADMIN_URL } from '../playwright.config';
import { ADMIN_EMAIL, MEMBER_EMAIL, NEW_WEDDING, PASSWORD, PLANNER_EMAIL } from './accounts';
import { collectErrors, signIn } from './helpers';

// пояс браузера намеренно не совпадает с поясом свадьбы
test.use({ timezoneId: 'America/New_York' });

const MEMBER_PASSWORD = 'e2e-member-password';
const PHONE = { width: 375, height: 740 };

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');

async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
}

test('свадьба → участник → пароль по ссылке → вход → семья и гости', async ({ page, browser }) => {
  const errors = collectErrors(page);
  await page.goto(ADMIN_URL);
  await signIn(page, PASSWORD, ADMIN_EMAIL);

  // свадьба
  await button(page, 'Новая свадьба').click();
  await page.getByLabel('Название').fill(NEW_WEDDING.name);
  await page.getByLabel('Адрес (slug)').fill(NEW_WEDDING.slug);
  await page.getByLabel('Дата и время').fill('2027-06-12T16:00');
  await page.getByLabel('Часовой пояс').selectOption('Europe/Moscow');
  await button(page, 'Создать').click();

  await expect(page.getByRole('heading', { name: NEW_WEDDING.name })).toBeVisible();
  await expect(page.getByText('12 июня 2027 г. в 16:00 (Europe/Moscow)')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Дата и время')).toHaveValue('2027-06-12T16:00');

  // участники: пара и организатор (роль выбирается в списке)
  await page.getByRole('link', { name: 'Участники' }).click();
  await button(page, 'Добавить участника').click();
  await page.getByLabel('Email').fill(MEMBER_EMAIL);
  await button(page, 'Добавить').click();
  const link = await page.getByRole('textbox', { name: 'Ссылка' }).inputValue();
  expect(link).toMatch(new RegExp(`^${ADMIN_URL}/accept-link#[\\w-]{43}$`));
  await button(page, 'Закрыть').click();

  await button(page, 'Добавить участника').click();
  await page.getByLabel('Email').fill(PLANNER_EMAIL);
  await page.getByRole('combobox', { name: 'Роль' }).click();
  await page.getByRole('option', { name: 'Организатор' }).click();
  await button(page, 'Добавить').click();
  await button(page, 'Закрыть').click();
  const planner = page.getByRole('row').filter({ hasText: PLANNER_EMAIL });
  await expect(planner).toContainText('Организатор');
  await expect(planner).toContainText('Пароль не задан');

  // новый участник задаёт пароль в своём браузере, на телефоне
  const context = await browser.newContext({ viewport: PHONE });
  const member = await context.newPage();
  const requested: string[] = [];
  member.on('request', (request) => requested.push(request.url()));
  await member.goto(link);
  await expectNoSidewaysScroll(member);
  await member.getByLabel('Новый пароль').fill(MEMBER_PASSWORD);
  await member.getByLabel('Повторите пароль').fill(MEMBER_PASSWORD);
  await button(member, 'Задать пароль').click();
  await expect(member.getByText(MEMBER_EMAIL)).toBeVisible();
  // токен убран из адреса и не уходил в адресах запросов
  await expect(member).toHaveURL(`${ADMIN_URL}/accept-link`);
  const token = link.split('#')[1]!;
  expect(requested.filter((url) => url.split('#')[0]!.includes(token))).toEqual([]);

  await button(member, 'Перейти ко входу').click();
  await signIn(member, MEMBER_PASSWORD, MEMBER_EMAIL);
  await member.getByRole('link', { name: NEW_WEDDING.name }).click();
  await expectNoSidewaysScroll(member);
  // паре не показываются действия администратора
  await expect(member.getByRole('button', { name: 'В архив' })).toHaveCount(0);
  await member.getByRole('link', { name: 'Участники' }).click();
  await expect(member.getByRole('row').filter({ hasText: PLANNER_EMAIL })).toBeVisible();
  await expect(button(member, 'Добавить участника')).toHaveCount(0);
  await expectNoSidewaysScroll(member);

  // гости
  await member.getByRole('link', { name: 'Гости' }).click();
  await expect(member.getByText('Гостей пока нет')).toBeVisible();
  await button(member, 'Добавить гостя').click();
  await member.getByLabel('Имя').fill('Константин');
  await member.getByLabel('Фамилия').fill('Константинопольский-Великолепный');
  await expectNoSidewaysScroll(member);
  await button(member, 'Добавить').click();

  await button(member, 'Добавить семью').click();
  await member.getByLabel('Название семьи').fill('Ивановы');
  await member.getByLabel('Email').fill('ivanovy@example.test');
  await button(member, 'Добавить').click();
  await button(member, 'Добавить в семью: Ивановы').click();
  await member.getByLabel('Имя').fill('Маша');
  await member.getByLabel('Ребёнок').check();
  await button(member, 'Добавить').click();
  await expect(
    member.getByText('Гостей: 2, из них детей: 1. Семей: 1. Отдельных гостей: 1'),
  ).toBeVisible();
  await expectNoSidewaysScroll(member);

  // перенос в другую семью
  await button(member, 'Изменить: Маша').click();
  await member.getByRole('combobox', { name: 'Семья' }).click();
  await member.getByRole('option', { name: /Константин/ }).click();
  await button(member, 'Сохранить').click();
  const solo = member.getByRole('table', { name: /Гости: Константин/ });
  await expect(solo.getByRole('row')).toHaveCount(2);

  await button(member, 'Изменить: Маша').click();
  await member.getByRole('combobox', { name: 'Семья' }).click();
  await member.getByRole('option', { name: 'Ивановы' }).click();
  await button(member, 'Сохранить').click();
  await member.getByRole('searchbox', { name: 'Поиск по имени' }).fill('маша');
  await expect(member.getByRole('heading', { name: 'Ивановы' })).toBeVisible();
  await expect(member.getByRole('heading', { name: /Константин/ })).toHaveCount(0);
  await member.getByRole('searchbox', { name: 'Поиск по имени' }).fill('');

  await button(member, 'Удалить семью: Ивановы').click();
  await expect(dialog(member)).toContainText('вместе с гостями: 1');
  await dialog(member).getByRole('button', { name: 'Удалить' }).click();
  await expect(
    member.getByText('Гостей: 1, из них детей: 0. Семей: 0. Отдельных гостей: 1'),
  ).toBeVisible();

  // семья сразу с людьми: название составляется из имён
  await button(member, 'Добавить семью').click();
  const person = (number: number) => member.getByRole('group', { name: `Гость ${number}` });
  await person(1).getByLabel('Имя').fill('Михаил');
  await person(2).getByLabel('Имя').fill('Анна');
  await expectNoSidewaysScroll(member);
  await button(member, 'Добавить').click();
  await expect(member.getByRole('heading', { name: 'Михаил & Анна' })).toBeVisible();
  await expect(
    member.getByText('Гостей: 3, из них детей: 0. Семей: 1. Отдельных гостей: 1'),
  ).toBeVisible();

  // ссылка одноразовая
  await member.goto('about:blank');
  await member.goto(link);
  await member.getByLabel('Новый пароль').fill(MEMBER_PASSWORD);
  await member.getByLabel('Повторите пароль').fill(MEMBER_PASSWORD);
  await button(member, 'Задать пароль').click();
  await expect(member.getByRole('heading', { name: 'Ссылка не действует' })).toBeVisible();
  await context.close();

  expect(errors).toEqual([]);
});

test('диалоги и таблицы проходятся с клавиатуры', async ({ page }) => {
  await page.goto(ADMIN_URL);
  await signIn(page, PASSWORD, ADMIN_EMAIL);
  await page.getByRole('link', { name: 'E2E свадьба' }).click();
  await page.getByRole('link', { name: 'Гости' }).click();

  // открыть, закрыть по Escape — фокус возвращается на кнопку
  const add = button(page, 'Добавить гостя');
  await add.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Имя')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(add).toBeFocused();

  // заполнить и отправить без мыши
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Имя')).toBeFocused();
  await page.keyboard.type('Борис');
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await expect(add).toBeFocused();

  // действия в строке достижимы по Tab, подтверждение начинается с «Отмена»
  const edit = button(page, 'Изменить: Борис');
  await edit.focus();
  await page.keyboard.press('Tab');
  const remove = button(page, 'Удалить: Борис');
  await expect(remove).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog(page).getByRole('button', { name: 'Отмена' })).toBeFocused();
  // фокус не выходит из окна
  for (let step = 0; step < 6; step += 1) {
    await page.keyboard.press('Tab');
    await expect(dialog(page).locator(':focus')).toHaveCount(1);
  }
  await page.keyboard.press('Escape');
  await expect(remove).toBeFocused();
});
