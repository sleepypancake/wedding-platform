import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Household } from '@wedding/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  defaultWedding,
  failure,
  json,
  meAs,
  never,
  noContent,
  renderAt,
  stubApi,
  unreachable,
  WEDDING_ID,
} from '@/test-utils';

const API = `/api/weddings/${WEDDING_ID}`;
const LIST = `GET ${API}/households`;
const PAGE = `/weddings/${WEDDING_ID}/guests`;
const ME = 'GET /api/auth/me';

const guest = (id: string, firstName: string, householdId: string, isChild = false) => ({
  id,
  householdId,
  firstName,
  lastName: null,
  isChild,
  plusOneAllowed: false,
  notes: null,
});

const households: Household[] = [
  {
    id: 'h1',
    name: 'Семёновы',
    contactEmail: null,
    contactPhone: '+7 000 000-00-00',
    notes: null,
    locale: null,
    guests: [guest('g1', 'Алёна', 'h1'), guest('g2', 'Миша', 'h1', true)],
  },
  {
    id: 'h2',
    name: 'Орловы',
    contactEmail: null,
    contactPhone: null,
    notes: null,
    locale: null,
    guests: [guest('g3', 'Олег', 'h2')],
  },
];

const signedIn = (role: 'COUPLE' | 'PLANNER' = 'PLANNER') => ({ [ME]: json(meAs(role)) });

const button = (name: string) => screen.findByRole('button', { name });
const dialog = () => screen.findByRole('dialog');
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Список гостей: состояния', () => {
  it('пока нет ответа, говорит, что загружает', async () => {
    stubApi({ ...signedIn(), [LIST]: never });

    renderAt(PAGE);

    expect(await screen.findByText('Загружаем…')).toHaveAttribute('role', 'status');
  });

  it('пустой список предлагает добавить гостя', async () => {
    stubApi({ ...signedIn(), [LIST]: json([]) });

    renderAt(PAGE);

    expect(await screen.findByText('Гостей пока нет')).toBeInTheDocument();
    expect(await button('Добавить гостя')).toBeEnabled();
  });

  it.each([
    ['нет ответа', unreachable],
    ['ошибка сервера', failure(500)],
  ])('%s: объявляет ошибку и даёт повторить', async (_case, reply) => {
    const api = stubApi({ ...signedIn(), [LIST]: reply });
    renderAt(PAGE);
    expect(await screen.findByRole('alert')).toHaveTextContent('API недоступен');

    api.handlers[LIST] = json(households);
    fireEvent.click(await button('Повторить'));

    expect(await screen.findByText('Алёна')).toBeInTheDocument();
  });

  it('без права не запрашивает список', async () => {
    const me = meAs('PLANNER');
    me.weddings[0]!.permissions = ['wedding.view'];
    const api = stubApi({ [ME]: json(me) });

    renderAt(PAGE);

    expect(await screen.findByRole('alert')).toHaveTextContent('Нет доступа');
    expect(api.requests.some(({ url }) => url.endsWith('/households'))).toBe(false);
    expect(screen.queryByRole('link', { name: 'Гости' })).not.toBeInTheDocument();
  });

  it('отказ API показывается как «Нет доступа»', async () => {
    stubApi({ ...signedIn(), [LIST]: failure(403) });

    renderAt(PAGE);

    expect(await screen.findByRole('alert')).toHaveTextContent('Нет доступа');
  });

  it('без права изменения нет кнопок', async () => {
    const me = meAs('PLANNER');
    me.weddings[0]!.permissions = ['wedding.view', 'guests.view'];
    stubApi({ [ME]: json(me), [LIST]: json(households) });

    renderAt(PAGE);

    await screen.findByText('Алёна');
    expect(screen.queryByRole('button', { name: /Добавить|Изменить|Удалить/ })).toBeNull();
  });
});

describe('Список гостей', () => {
  it('показывает семьи, гостей и счётчики', async () => {
    stubApi({ ...signedIn(), [LIST]: json(households) });

    renderAt(PAGE);

    expect(await screen.findByText('Гостей: 3, из них детей: 1. Семей: 2')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Орловы' })).toBeInTheDocument();
    expect(screen.getByText('+7 000 000-00-00')).toBeInTheDocument();
  });

  it('ищет по имени гостя и семьи, не различая е и ё', async () => {
    stubApi({ ...signedIn(), [LIST]: json(households) });
    renderAt(PAGE);
    await screen.findByText('Алёна');

    type('Поиск по имени', 'алена');
    expect(screen.getByRole('heading', { name: 'Семёновы' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Орловы' })).not.toBeInTheDocument();

    type('Поиск по имени', 'орлов');
    expect(screen.getByRole('heading', { name: 'Орловы' })).toBeInTheDocument();

    type('Поиск по имени', 'никто');
    expect(screen.getByText('Никого не нашлось')).toBeInTheDocument();
  });

  it('одного гостя добавляет вместе с семьёй по его имени', async () => {
    const api = stubApi({
      ...signedIn(),
      [LIST]: json([]),
      [`POST ${API}/households`]: json(households[0], 201),
    });
    renderAt(PAGE);

    fireEvent.click(await button('Добавить гостя'));
    await dialog();
    type('Имя', ' Анна ');
    type('Фамилия', 'Белова');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ребёнок' }));
    api.handlers[LIST] = json(households);
    fireEvent.click(await button('Добавить'));

    expect(await screen.findByText('Алёна')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await api.sent(`POST ${API}/households`)).toEqual({
      name: 'Анна Белова',
      guests: [
        {
          firstName: 'Анна',
          lastName: 'Белова',
          isChild: true,
          plusOneAllowed: false,
          notes: null,
        },
      ],
    });
  });

  it('не отправляет гостя без имени и переходит к полю', async () => {
    const api = stubApi({ ...signedIn(), [LIST]: json([]) });
    renderAt(PAGE);

    fireEvent.click(await button('Добавить гостя'));
    await dialog();
    fireEvent.click(await button('Добавить'));

    expect(screen.getByLabelText('Имя')).toHaveAccessibleDescription(
      'Введите имя, не длиннее 100 символов',
    );
    expect(screen.getByLabelText('Имя')).toHaveFocus();
    expect(api.requests.some(({ method }) => method === 'POST')).toBe(false);
  });

  it('при ошибке оставляет окно с сообщением', async () => {
    stubApi({ ...signedIn(), [LIST]: json([]), [`POST ${API}/households`]: failure(409) });
    renderAt(PAGE);

    fireEvent.click(await button('Добавить гостя'));
    await dialog();
    type('Имя', 'Анна');
    fireEvent.click(await button('Добавить'));

    expect(await screen.findByRole('alert')).toHaveTextContent('Список заполнен');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('перед удалением семьи говорит, сколько гостей удалится', async () => {
    const api = stubApi({
      ...signedIn(),
      [LIST]: json(households),
      [`DELETE ${API}/households/h1`]: noContent,
    });
    renderAt(PAGE);

    fireEvent.click(await button('Удалить семью: Семёновы'));
    const window = await dialog();
    expect(window).toHaveTextContent('вместе с гостями: 2');
    expect(api.requests.some(({ method }) => method === 'DELETE')).toBe(false);

    api.handlers[LIST] = json(households.slice(1));
    fireEvent.click(within(window).getByRole('button', { name: 'Удалить' }));

    await waitFor(() => expect(screen.queryByText('Алёна')).not.toBeInTheDocument());
  });

  it('предупреждает, что после последнего гостя семья останется пустой', async () => {
    stubApi({ ...signedIn(), [LIST]: json(households) });
    renderAt(PAGE);

    fireEvent.click(await button('Удалить: Олег'));

    expect(await dialog()).toHaveTextContent('Семья «Орловы» останется без гостей');
  });
});

describe('Новая семья и «+1»', () => {
  const open = async (list: Household[] = []) => {
    const api = stubApi({
      ...signedIn(),
      [LIST]: json(list),
      [`POST ${API}/households`]: json(households[0], 201),
      [`PATCH ${API}/guests/g3`]: json(households[1]!.guests[0]),
    });
    renderAt(PAGE);
    await button('Добавить семью');
    return api;
  };
  const person = (number: number) => within(screen.getByRole('group', { name: `Гость ${number}` }));
  const name = (number: number, value: string) =>
    fireEvent.change(person(number).getByLabelText('Имя'), { target: { value } });

  it('людей вписывают сразу, а название составляется из имён', async () => {
    const api = await open();
    fireEvent.click(await button('Добавить семью'));
    await dialog();

    name(1, 'Михаил');
    name(2, 'Анна');
    fireEvent.click(await button('Ещё человек'));
    name(3, 'Петя');
    fireEvent.click(person(3).getByRole('checkbox', { name: 'Ребёнок' }));
    fireEvent.click(await button('Ещё человек'));
    expect(screen.queryByRole('checkbox', { name: 'Может прийти с +1' })).toBeNull();
    fireEvent.click(await button('Добавить'));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await api.sent(`POST ${API}/households`)).toMatchObject({
      name: 'Михаил & Анна & Петя',
      guests: [
        { firstName: 'Михаил', isChild: false },
        { firstName: 'Анна', isChild: false },
        { firstName: 'Петя', isChild: true },
      ],
    });
  });

  it('убранный и незаполненный не отправляются, вписанное название сохраняется', async () => {
    const api = await open();
    fireEvent.click(await button('Добавить семью'));
    await dialog();

    name(1, 'Лишний');
    fireEvent.click(await button('Убрать гостя 1'));
    expect(screen.getByRole('button', { name: 'Ещё человек' })).toHaveFocus();
    type('Название семьи', 'Орловы');
    fireEvent.click(await button('Добавить'));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await api.sent(`POST ${API}/households`)).toMatchObject({ name: 'Орловы', guests: [] });
  });

  it('человека без имени не отправляет и переходит к его полю', async () => {
    const api = await open();
    fireEvent.click(await button('Добавить семью'));
    await dialog();

    fireEvent.click(person(2).getByRole('checkbox', { name: 'Ребёнок' }));
    fireEvent.click(await button('Добавить'));

    expect(person(2).getByLabelText('Имя')).toHaveFocus();
    expect(person(2).getByLabelText('Имя')).toHaveAccessibleDescription(
      'Введите имя, не длиннее 100 символов',
    );
    expect(api.requests.some(({ method }) => method === 'POST')).toBe(false);
  });

  it('не винит название, пока не хватает имени, и не переносит ошибку на новую строку', async () => {
    await open();
    fireEvent.click(await button('Добавить семью'));
    await dialog();

    fireEvent.click(person(2).getByRole('checkbox', { name: 'Ребёнок' }));
    fireEvent.click(await button('Добавить'));
    expect(screen.getByLabelText('Название семьи')).not.toBeInvalid();

    fireEvent.click(await button('Убрать гостя 2'));
    fireEvent.click(await button('Ещё человек'));
    expect(person(2).getByLabelText('Имя')).not.toBeInvalid();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('на пределе людей не добавляет и не теряет фокус', async () => {
    await open();
    fireEvent.click(await button('Добавить семью'));
    await dialog();
    const more = await button('Ещё человек');
    for (let count = 2; count < 20; count += 1) fireEvent.click(more);

    expect(more).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(more);
    expect(screen.getAllByRole('group', { name: /^Гость \d+$/ })).toHaveLength(20);
    fireEvent.click(screen.getByRole('button', { name: 'Убрать гостя 20' }));
    expect(more).toHaveFocus();
  });

  it('«+1» есть у гостя, который в семье один, и виден в списке', async () => {
    const alone = structuredClone(households);
    alone[1]!.guests[0]!.plusOneAllowed = true;
    const api = await open(alone);
    expect(screen.getByText('· можно +1')).toBeInTheDocument();

    fireEvent.click(await button('Изменить: Олег'));
    await dialog();
    const plusOne = screen.getByRole('checkbox', { name: 'Может прийти с +1' });
    expect(plusOne).toBeChecked();
    fireEvent.click(plusOne);
    fireEvent.click(await button('Сохранить'));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await api.sent(`PATCH ${API}/guests/g3`)).toMatchObject({ plusOneAllowed: false });
  });

  it('у гостя из семьи в несколько человек «+1» нет', async () => {
    await open(households);

    fireEvent.click(await button('Изменить: Алёна'));
    await dialog();

    expect(screen.queryByRole('checkbox', { name: 'Может прийти с +1' })).toBeNull();
  });
});

describe('Одиночный гость', () => {
  const solo: Household = {
    id: 'h3',
    name: 'Анна Белова',
    contactEmail: null,
    contactPhone: '+7 000 000-00-01',
    notes: 'С прошлой работы',
    locale: null,
    guests: [{ ...guest('g4', 'Анна', 'h3'), lastName: 'Белова', plusOneAllowed: true }],
  };

  const open = async () => {
    const api = stubApi({
      ...signedIn(),
      [LIST]: json([households[0]!, solo]),
      [`PATCH ${API}/guests/g4`]: json(solo.guests[0]),
      [`PATCH ${API}/households/h3`]: json(solo),
      [`DELETE ${API}/households/h3`]: noContent,
      [`POST ${API}/households/h3/guests`]: json(solo.guests[0], 201),
    });
    renderAt(PAGE);
    await screen.findByText('Алёна');
    return api;
  };
  const changes = (api: Awaited<ReturnType<typeof open>>) =>
    api.requests
      .filter(({ method }) => method !== 'GET')
      .map(({ method, url }) => `${method} ${new URL(url).pathname.replace(API, '')}`);
  const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

  it('показывается именем, без слов о семье', async () => {
    await open();

    expect(screen.getByRole('heading', { name: 'Анна Белова' })).toBeInTheDocument();
    expect(
      screen.getByText('Гостей: 3, из них детей: 1. Семей: 1. Отдельных гостей: 1'),
    ).toBeInTheDocument();
    expect(screen.getByText('С прошлой работы')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /семью: Анна/ })).toBeNull();
    expect(screen.queryByRole('table', { name: /Анна/ })).toBeNull();
  });

  it('изменяется одним окном вместе с контактами, название следует за именем', async () => {
    const api = await open();

    fireEvent.click(await button('Изменить: Анна Белова'));
    await dialog();
    expect(screen.getByLabelText('Телефон')).toHaveValue('+7 000 000-00-01');
    expect(screen.getByLabelText('Заметка')).toHaveValue('С прошлой работы');
    type('Фамилия', 'Орлова');
    type('Email', 'anna@example.test');
    fireEvent.click(await button('Сохранить'));

    await closed();
    expect(await api.sent(`PATCH ${API}/guests/g4`)).toMatchObject({
      lastName: 'Орлова',
      plusOneAllowed: true,
      notes: 'С прошлой работы',
    });
    expect(await api.sent(`PATCH ${API}/households/h3`)).toEqual({
      name: 'Анна Орлова',
      contactPhone: '+7 000 000-00-01',
      contactEmail: 'anna@example.test',
      notes: null,
    });
  });

  it('без смены имени не трогает название семьи', async () => {
    const api = await open();

    fireEvent.click(await button('Изменить: Анна Белова'));
    await dialog();
    type('Телефон', '+7 000 000-00-02');
    fireEvent.click(await button('Сохранить'));

    await closed();
    expect(await api.sent(`PATCH ${API}/households/h3`)).not.toHaveProperty('name');
  });

  it('если в семью успели добавить человека, удаляет только гостя', async () => {
    const api = await open();
    api.handlers[`DELETE ${API}/guests/g4`] = noContent;
    api.handlers[LIST] = json([{ ...solo, guests: [...solo.guests, guest('g5', 'Пётр', 'h3')] }]);

    fireEvent.click(await button('Удалить: Анна Белова'));
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Удалить' }));

    await closed();
    expect(changes(api)).toEqual(['DELETE /guests/g4']);
  });

  it('удаляется целиком, пустой семьи не остаётся', async () => {
    const api = await open();

    fireEvent.click(await button('Удалить: Анна Белова'));
    const window = await dialog();
    expect(window).not.toHaveTextContent('емь');
    fireEvent.click(within(window).getByRole('button', { name: 'Удалить' }));

    await closed();
    expect(changes(api)).toEqual(['DELETE /households/h3']);
  });

  it('с добавлением человека становится семьёй с названием из имён', async () => {
    const api = await open();

    fireEvent.click(await button('Добавить человека: Анна Белова'));
    expect(await dialog()).toHaveTextContent('Отметка «+1» снимется');
    type('Имя', 'Пётр');
    fireEvent.click(await button('Добавить'));

    await closed();
    expect(changes(api)).toEqual(['PATCH /households/h3', 'POST /households/h3/guests']);
    expect(await api.sent(`PATCH ${API}/households/h3`)).toEqual({ name: 'Анна & Пётр' });
  });

  it('при переносе в семью не оставляет за собой пустую', async () => {
    const api = await open();

    fireEvent.click(await button('Изменить: Анна Белова'));
    await dialog();
    const select = screen.getByRole('combobox', { name: 'Семья' });
    expect(select).toHaveTextContent('Отдельно, не в семье');
    fireEvent.click(select);
    // список принимает щелчок только по подсвеченному пункту: сначала наводим мышь
    const option = await screen.findByRole('option', { name: 'Семёновы' });
    fireEvent.mouseMove(option);
    await waitFor(() => expect(option).toHaveAttribute('data-highlighted'));
    fireEvent.click(option);
    await waitFor(() => expect(select).toHaveTextContent('Семёновы'));
    // после переноса прежняя семья пуста
    api.handlers[LIST] = json([households[0], { ...solo, guests: [] }]);
    fireEvent.click(await button('Сохранить'));

    await closed();
    expect(changes(api)).toEqual(['PATCH /guests/g4', 'DELETE /households/h3']);
    expect(await api.sent(`PATCH ${API}/guests/g4`)).toMatchObject({ householdId: 'h1' });
  });
});

describe('Окна и медленная сеть', () => {
  it('ответ на отменённое окно не закрывает открытое после него', async () => {
    let answer!: () => void;
    const api = stubApi({
      ...signedIn(),
      [LIST]: json(households),
      [`POST ${API}/households`]: () =>
        new Promise<Response>((resolve) => {
          answer = () => resolve(Response.json(households[0], { status: 201 }));
        }),
    });
    renderAt(PAGE);

    fireEvent.click(await button('Добавить гостя'));
    await dialog();
    type('Имя', 'Тест');
    fireEvent.click(await button('Добавить'));
    await button('Сохраняем…');
    fireEvent.click(await button('Отмена'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(await button('Добавить семью'));
    await dialog();

    const reads = () => api.requests.filter((request) => request.method === 'GET').length;
    const before = reads();
    answer();

    // список перечитан — значит, ответ уже обработан
    await waitFor(() => expect(reads()).toBeGreaterThan(before));
    expect(screen.getByRole('dialog', { name: 'Новая семья' })).toBeInTheDocument();
  });
});

describe('Язык приглашения семьи', () => {
  const bilingual = { ...defaultWedding, languages: ['ru', 'en'] };

  const open = (wedding = bilingual) => {
    const api = stubApi({
      ...signedIn(),
      [`GET ${API}`]: json(wedding),
      [LIST]: json(households),
      [`PATCH ${API}/households/h1`]: json(households[0]),
      [`POST ${API}/households`]: json(households[0], 201),
    });
    renderAt(PAGE);
    return api;
  };

  it('в окне семьи есть выбор языка из языков свадьбы', async () => {
    open();

    fireEvent.click(await button('Изменить семью: Семёновы'));
    await dialog();
    const select = await screen.findByLabelText('Язык приглашения');

    expect(select).toHaveValue('');
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Как у свадьбы: Русский (ru)', 'Русский (ru)', 'Английский (en)']);
  });

  it('выбранный язык сохраняется у семьи, а «как у свадьбы» стирает его', async () => {
    const api = open();
    fireEvent.click(await button('Изменить семью: Семёновы'));
    await dialog();

    fireEvent.change(await screen.findByLabelText('Язык приглашения'), { target: { value: 'en' } });
    fireEvent.click(await button('Сохранить'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await api.sent(`PATCH ${API}/households/h1`)).toMatchObject({ locale: 'en' });

    fireEvent.click(await button('Изменить семью: Семёновы'));
    await dialog();
    fireEvent.change(await screen.findByLabelText('Язык приглашения'), { target: { value: '' } });
    fireEvent.click(await button('Сохранить'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await api.sent(`PATCH ${API}/households/h1`)).toMatchObject({ locale: null });
  });

  it('новая семья тоже получает язык', async () => {
    const api = open();
    fireEvent.click(await button('Добавить семью'));
    await dialog();

    fireEvent.change(screen.getByLabelText('Название семьи'), { target: { value: 'Орловы' } });
    fireEvent.change(await screen.findByLabelText('Язык приглашения'), { target: { value: 'en' } });
    fireEvent.click(await button('Добавить'));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await api.sent(`POST ${API}/households`)).toMatchObject({
      name: 'Орловы',
      locale: 'en',
    });
  });

  it('у свадьбы на одном языке выбора нет, и язык семьи не трогается', async () => {
    const api = open(defaultWedding);
    fireEvent.click(await button('Изменить семью: Семёновы'));
    await dialog();

    expect(screen.queryByLabelText('Язык приглашения')).not.toBeInTheDocument();
    fireEvent.click(await button('Сохранить'));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await api.sent(`PATCH ${API}/households/h1`)).not.toHaveProperty('locale');
  });
});
