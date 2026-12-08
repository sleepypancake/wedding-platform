import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Household } from '@wedding/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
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
  notes: null,
});

const households: Household[] = [
  {
    id: 'h1',
    name: 'Семёновы',
    contactEmail: null,
    contactPhone: '+7 000 000-00-00',
    notes: null,
    guests: [guest('g1', 'Алёна', 'h1'), guest('g2', 'Миша', 'h1', true)],
  },
  {
    id: 'h2',
    name: 'Орловы',
    contactEmail: null,
    contactPhone: null,
    notes: null,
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
      guests: [{ firstName: 'Анна', lastName: 'Белова', isChild: true, notes: null }],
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
