import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Wedding } from '@wedding/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { instantToWallTime, wallTimeToInstant } from '@/lib/event-date';
import { failure, json, location, meAs, renderAt, stubApi, WEDDING_ID } from '@/test-utils';

const API = `/api/weddings/${WEDDING_ID}`;
const ME = 'GET /api/auth/me';
const GET = `GET ${API}`;
const PAGE = `/weddings/${WEDDING_ID}`;

const wedding: Wedding = {
  id: WEDDING_ID,
  name: 'Тестовая свадьба',
  slug: 'test-wedding',
  status: 'DRAFT',
  eventDate: '2027-06-12T12:00:00.000Z',
  timezone: 'Asia/Vladivostok',
  rsvpDeadline: null,
  siteUrl: null,
  languages: ['ru'],
  siteFrontendKey: null,
};

const button = (name: string) => screen.findByRole('button', { name });
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Дата в часовом поясе свадьбы', () => {
  it.each([
    ['2027-06-12T15:00', 'Europe/Moscow', '2027-06-12T12:00:00.000Z'],
    ['2027-06-12T15:00', 'Asia/Kolkata', '2027-06-12T09:30:00.000Z'],
    ['2027-01-15T00:30', 'America/New_York', '2027-01-15T05:30:00.000Z'],
    ['2027-07-15T00:30', 'America/New_York', '2027-07-15T04:30:00.000Z'],
  ])('%s в %s — это %s и обратно', (wall, zone, instant) => {
    expect(wallTimeToInstant(wall, zone)).toBe(instant);
    expect(instantToWallTime(instant, zone)).toBe(wall);
  });

  it('пропущенное при переводе часов время сдвигается вперёд', () => {
    expect(wallTimeToInstant('2027-03-28T02:30', 'Europe/Berlin')).toBe('2027-03-28T01:30:00.000Z');
  });

  it('повторившееся время берётся раньшим', () => {
    expect(wallTimeToInstant('2027-10-31T02:30', 'Europe/Berlin')).toBe('2027-10-31T00:30:00.000Z');
  });

  it('не дата — null', () => {
    expect(wallTimeToInstant('когда-нибудь', 'UTC')).toBeNull();
  });
});

describe('Настройки свадьбы', () => {
  const open = (role: 'COUPLE' | 'PLATFORM_ADMIN' = 'COUPLE', data: Wedding = wedding) => {
    const api = stubApi({
      [ME]: json(meAs(role)),
      [GET]: json(data),
      [`PATCH ${API}`]: json(data),
      [`PATCH ${API}/management`]: json({ ...data, status: 'ARCHIVED' }),
    });
    renderAt(PAGE);
    return api;
  };

  it('показывает дату в поясе свадьбы, а не браузера', async () => {
    open();

    expect(await screen.findByLabelText('Дата и время')).toHaveValue('2027-06-12T22:00');
    expect(screen.getByLabelText('Часовой пояс')).toHaveValue('Asia/Vladivostok');
    expect(screen.getByText(/12 июня 2027 г\. в 22:00/)).toBeInTheDocument();
  });

  it('не пересылает дату, если её не трогали', async () => {
    const api = open();
    await screen.findByLabelText('Название');

    type('Название', 'Новое название');
    fireEvent.click(await button('Сохранить'));

    expect(await screen.findByText('Сохранено')).toBeInTheDocument();
    expect(await api.sent(`PATCH ${API}`)).toEqual({ name: 'Новое название' });
  });

  it('новую дату переводит из выбранного пояса', async () => {
    const api = open();
    await screen.findByLabelText('Название');

    type('Дата и время', '2027-08-01T16:00');
    type('Часовой пояс', 'Europe/Moscow');
    fireEvent.click(await button('Сохранить'));

    await screen.findByText('Сохранено');
    expect(await api.sent(`PATCH ${API}`)).toEqual({
      eventDate: '2027-08-01T13:00:00.000Z',
      timezone: 'Europe/Moscow',
    });
  });

  it('после перечитывания не откатывает чужую правку даты и пояса', async () => {
    const api = stubApi({ [ME]: json(meAs('COUPLE')), [GET]: json(wedding) });
    const queryClient = renderAt(PAGE);
    await screen.findByLabelText('Название');
    const changed = { ...wedding, eventDate: '2027-09-01T09:00:00.000Z', timezone: 'UTC' };
    api.handlers[GET] = json(changed);
    api.handlers[`PATCH ${API}`] = json(changed);
    await queryClient.invalidateQueries();
    // строка «Настроек» с поясом: дата есть ещё и в карточке свадьбы над разделами
    await screen.findByText(/1 сентября 2027.*\(UTC\)/);

    for (const name of ['Первое название', 'Второе название']) {
      type('Название', name);
      fireEvent.click(await button('Сохранить'));

      await waitFor(async () => expect(await api.sent(`PATCH ${API}`)).toEqual({ name }));
      await button('Сохранить');
    }
  });

  it('пустая дата стирается', async () => {
    const api = open();
    await screen.findByLabelText('Название');

    type('Дата и время', '');
    fireEvent.click(await button('Сохранить'));

    await screen.findByText('Сохранено');
    expect(await api.sent(`PATCH ${API}`)).toMatchObject({ eventDate: null });
  });

  it('паре не показывает адрес и статус', async () => {
    open('COUPLE');

    await screen.findByLabelText('Название');
    expect(screen.queryByLabelText('Адрес (slug)')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'В архив' })).not.toBeInTheDocument();
  });

  it('администратор архивирует после подтверждения', async () => {
    const api = open('PLATFORM_ADMIN');

    fireEvent.click(await button('В архив'));
    const window = await screen.findByRole('dialog');
    expect(api.requests.some(({ method }) => method === 'PATCH')).toBe(false);
    api.handlers[GET] = json({ ...wedding, status: 'ARCHIVED' });
    fireEvent.click(within(window).getByRole('button', { name: 'В архив' }));

    expect(await button('Вернуть из архива')).toBeInTheDocument();
    expect(await api.sent(`PATCH ${API}/management`)).toEqual({ status: 'ARCHIVED' });
  });

  it('незнакомая свадьба — «не найдена»', async () => {
    stubApi({ [ME]: json(meAs('COUPLE')) });

    renderAt('/weddings/unknown');

    expect(await screen.findByRole('alert')).toHaveTextContent('Свадьба не найдена');
  });
});

describe('Настройки: срок ответа, адрес и языки сайта', () => {
  const site: Wedding = {
    ...wedding,
    rsvpDeadline: '2027-05-01T09:00:00.000Z',
    siteUrl: 'https://wedding.example.test',
    languages: ['ru', 'en'],
  };

  const open = (role: 'COUPLE' | 'PLANNER' | 'PLATFORM_ADMIN' = 'COUPLE', data: Wedding = site) => {
    const api = stubApi({
      [ME]: json(meAs(role)),
      [GET]: json(data),
      [`PATCH ${API}`]: json(data),
      [`PATCH ${API}/management`]: json(data),
      [`PUT ${API}/languages`]: json(data),
    });
    renderAt(PAGE);
    return api;
  };

  it('адрес, языки и срок ответа видны всем участникам', async () => {
    open('PLANNER');

    expect(
      await screen.findByText(/Адрес сайта: https:\/\/wedding\.example\.test/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Языки сайта: Русский \(ru\) — основной, Английский \(en\)/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Срок ответа гостей: 1 мая 2027 г\. в 19:00/)).toBeInTheDocument();
  });

  it('без адреса и срока пишет об этом словами', async () => {
    open('COUPLE', { ...wedding, rsvpDeadline: null, siteUrl: null, languages: ['ru'] });

    expect(await screen.findByText('Адрес сайта: не задан')).toBeInTheDocument();
    expect(screen.getByText(/Срок ответа гостей: не ограничен/)).toBeInTheDocument();
  });

  it('срок ответа показывается в поясе свадьбы и сохраняется только после правки', async () => {
    const api = open();
    expect(await screen.findByLabelText('Срок ответа гостей')).toHaveValue('2027-05-01T19:00');

    type('Название', 'Другое название');
    fireEvent.click(await button('Сохранить'));
    await screen.findByText('Сохранено');
    expect(await api.sent(`PATCH ${API}`)).toEqual({ name: 'Другое название' });

    type('Срок ответа гостей', '2027-05-10T20:00');
    fireEvent.click(await button('Сохранить'));
    await waitFor(async () =>
      expect(await api.sent(`PATCH ${API}`)).toEqual({ rsvpDeadline: '2027-05-10T10:00:00.000Z' }),
    );
  });

  it('пустой срок ответа стирается', async () => {
    const api = open();
    await screen.findByLabelText('Срок ответа гостей');

    type('Срок ответа гостей', '');
    fireEvent.click(await button('Сохранить'));

    await screen.findByText('Сохранено');
    expect(await api.sent(`PATCH ${API}`)).toEqual({ rsvpDeadline: null });
  });

  it('адрес сайта меняет только администратор, языки — и пара', async () => {
    open('COUPLE');
    await screen.findByLabelText('Название');

    expect(screen.queryByLabelText('Адрес сайта')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Коды языков')).toHaveValue('ru, en');
  });

  it('администратор сохраняет адрес сайта свадьбы без сайта на платформе', async () => {
    const api = open('PLATFORM_ADMIN');
    await screen.findByLabelText('Адрес сайта');

    type('Адрес сайта', 'https://Wedding.Example.test/');
    fireEvent.click(await button('Сохранить адрес сайта'));

    await waitFor(async () =>
      expect(await api.sent(`PATCH ${API}/management`)).toEqual({
        siteUrl: 'https://wedding.example.test',
      }),
    );
  });

  it('пустой адрес сайта стирается', async () => {
    const api = open('PLATFORM_ADMIN');
    await screen.findByLabelText('Адрес сайта');

    type('Адрес сайта', '');
    fireEvent.click(await button('Сохранить адрес сайта'));

    await waitFor(async () =>
      expect(await api.sent(`PATCH ${API}/management`)).toMatchObject({ siteUrl: null }),
    );
  });

  it.each([
    ['https://example.test/путь', 'Нужен адрес вида https://example.test без пути'],
    ['example.test', 'Нужен адрес вида https://example.test без пути'],
  ])('Адрес сайта «%s» не отправляется', async (value, message) => {
    const api = open('PLATFORM_ADMIN');
    await screen.findByLabelText('Адрес сайта');

    type('Адрес сайта', value);
    fireEvent.click(await button('Сохранить адрес сайта'));

    expect(await screen.findByText(new RegExp(message))).toBeInTheDocument();
    expect(api.requests.some(({ url }) => url.endsWith('/management'))).toBe(false);
  });

  it('у свадьбы с сайтом вместо поля — ссылка на блок «Адреса»', async () => {
    open('PLATFORM_ADMIN', { ...site, siteFrontendKey: 'dolce-vita' });
    expect(await screen.findByRole('link', { name: '«Сайт», блок «Адреса»' })).toHaveAttribute(
      'href',
      `/weddings/${WEDDING_ID}/site`,
    );
    expect(screen.queryByLabelText('Адрес сайта')).not.toBeInTheDocument();
  });

  it('без сайта: пара сохраняет коды языков, первый — основной', async () => {
    const api = open('COUPLE');
    await screen.findByLabelText('Коды языков');

    type('Коды языков', 'EN, ru');
    fireEvent.click(await button('Сохранить языки'));

    await waitFor(async () =>
      expect(await api.sent(`PUT ${API}/languages`)).toEqual({ languages: ['en', 'ru'] }),
    );
  });

  it.each(['ru, ru', '', 'русский'])('Коды языков «%s» не отправляются', async (value) => {
    const api = open('COUPLE');
    await screen.findByLabelText('Коды языков');

    type('Коды языков', value);
    fireEvent.click(await button('Сохранить языки'));

    expect(await screen.findByText(/Коды языков через запятую/)).toBeInTheDocument();
    expect(api.requests.some(({ url }) => url.endsWith('/languages'))).toBe(false);
  });

  it('с сайтом: только языки дизайна, выбор основного и предупреждение при выключении', async () => {
    const api = open('PLANNER', {
      ...site,
      siteFrontendKey: 'dolce-vita',
      languages: ['ru', 'en'],
    });
    const armenian = await screen.findByRole('checkbox', { name: 'Армянский (hy)' });
    expect(screen.getByRole('checkbox', { name: 'Русский (ru)' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Английский (en)' })).toBeChecked();
    expect(armenian).not.toBeChecked();
    // языков вне дизайна не предлагается
    expect(screen.queryByLabelText('Коды языков')).not.toBeInTheDocument();

    fireEvent.click(armenian);
    fireEvent.change(screen.getByLabelText('Основной язык'), { target: { value: 'hy' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Английский (en)' }));
    fireEvent.click(await button('Сохранить языки'));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(
      'Семьи с этим языком получат ссылку на основном языке; тексты на нём сохранятся.',
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Выключить' }));
    await waitFor(async () =>
      expect(await api.sent(`PUT ${API}/languages`)).toEqual({ languages: ['hy', 'ru'] }),
    );
  });

  it('с сайтом: «Сохранено» не пропадает, когда форма получает новые языки', async () => {
    const before: Wedding = { ...site, siteFrontendKey: 'dolce-vita', languages: ['ru'] };
    stubApi({
      [ME]: json(meAs('COUPLE')),
      [GET]: json(before),
      [`PUT ${API}/languages`]: json({ ...before, languages: ['ru', 'en'] }),
    });
    renderAt(PAGE);

    fireEvent.click(await screen.findByRole('checkbox', { name: 'Английский (en)' }));
    fireEvent.click(await button('Сохранить языки'));

    // шапка показывает новые языки — форма уже пересоздана по ним, а статус остался
    await screen.findByText(/Языки сайта: Русский \(ru\) — основной, Английский \(en\)/);
    expect(await screen.findByRole('status')).toHaveTextContent('Сохранено');
    expect(screen.getByRole('checkbox', { name: 'Английский (en)' })).toBeChecked();
  });

  it('с сайтом: снять все языки нельзя', async () => {
    const api = open('COUPLE', { ...site, siteFrontendKey: 'dolce-vita', languages: ['ru'] });
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Русский (ru)' }));
    fireEvent.click(await button('Сохранить языки'));

    expect(await screen.findByText('Выберите хотя бы один язык')).toBeInTheDocument();
    expect(api.requests.some(({ url }) => url.endsWith('/languages'))).toBe(false);
  });
});

describe('Новая свадьба', () => {
  it('кнопка есть только у администратора платформы', async () => {
    stubApi({ [ME]: json(meAs('COUPLE')) });

    renderAt('/');

    await screen.findByRole('heading', { name: 'Мои свадьбы' });
    expect(screen.queryByRole('button', { name: 'Новая свадьба' })).not.toBeInTheDocument();
  });

  it('создаёт свадьбу и открывает её', async () => {
    const api = stubApi({
      [ME]: json(meAs('PLATFORM_ADMIN')),
      'POST /api/weddings': json(wedding, 201),
      [GET]: json(wedding),
    });
    renderAt('/');

    fireEvent.click(await button('Новая свадьба'));
    await screen.findByRole('dialog');
    type('Название', 'Тестовая свадьба');
    type('Адрес (slug)', 'test-wedding');
    type('Дата и время', '2027-06-12T16:00');
    fireEvent.click(await button('Создать'));

    await waitFor(() => expect(location()).toBe(PAGE));
    expect(await api.sent('POST /api/weddings')).toEqual({
      name: 'Тестовая свадьба',
      slug: 'test-wedding',
      eventDate: '2027-06-12T12:00:00.000Z',
      timezone: 'Asia/Yerevan',
    });
  });

  it('занятый адрес объясняет ошибку', async () => {
    stubApi({ [ME]: json(meAs('PLATFORM_ADMIN')), 'POST /api/weddings': failure(409) });
    renderAt('/');

    fireEvent.click(await button('Новая свадьба'));
    await screen.findByRole('dialog');
    type('Название', 'Test');
    type('Адрес (slug)', 'test-wedding');
    fireEvent.click(await button('Создать'));

    expect(await screen.findByRole('alert')).toHaveTextContent('Такой адрес уже занят');
  });
});
