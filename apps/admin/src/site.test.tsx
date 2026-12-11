import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Domain, MeResponse, Website, WebsiteSection } from '@wedding/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { failure, json, meAs, renderAt, stubApi, WEDDING_ID } from '@/test-utils';

const API = `/api/weddings/${WEDDING_ID}/website`;
const PAGE = `/weddings/${WEDDING_ID}/site`;
const ME = 'GET /api/auth/me';
const GET = `GET ${API}`;
const EVENT_ID = '11111111-1111-4111-8111-111111111111';
const POINT_ID = '22222222-2222-4222-8222-222222222222';

const section = (key: string, over: Partial<WebsiteSection> = {}): WebsiteSection => ({
  key,
  version: 0,
  content: {},
  translations: {},
  updatedAt: null,
  ...over,
});

const SECTION_KEYS = ['welcome', 'schedule', 'location', 'dressCode', 'wishes', 'meta'];

const website = (
  over: Partial<Website> = {},
  sections: Partial<Record<string, Partial<WebsiteSection>>> = {},
): Website => ({
  id: '33333333-3333-4333-8333-333333333333',
  frontendKey: 'dolce-vita',
  status: 'DRAFT',
  languages: ['ru'],
  siteUrl: 'https://wedding.example.test',
  lastPublishedAt: null,
  publicationCount: 0,
  hasUnpublishedChanges: true,
  sections: SECTION_KEYS.map((key) => section(key, sections[key])),
  ...over,
});

// всё обязательное заполнено на русском
const READY = {
  welcome: { translations: { ru: { nameFirst: 'Анна', nameSecond: 'Михаил' } } },
  schedule: {
    content: { events: [{ id: EVENT_ID, time: '16:00', illustration: 'rings' }] },
    translations: { ru: { events: { [EVENT_ID]: { title: 'Церемония' } } } },
  },
  location: {
    content: { points: [{ id: POINT_ID, mapUrl: '', routeUrl: '', photo: null }] },
    translations: { ru: { points: { [POINT_ID]: { name: 'Сад у озера' } } } },
  },
};

function open({
  site = website(),
  me = meAs('PLANNER'),
  extra = {},
}: { site?: Website | null; me?: MeResponse; extra?: Parameters<typeof stubApi>[0] } = {}) {
  const api = stubApi({
    [ME]: json(me),
    [GET]: site ? json(site) : failure(404),
    ...extra,
  });
  renderAt(PAGE);
  return api;
}

const button = (name: string | RegExp) => screen.findByRole('button', { name });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Сайт: состояния раздела', () => {
  it('раздел «Сайт» есть в меню свадьбы у организатора', async () => {
    open();
    expect(await screen.findByRole('link', { name: 'Сайт' })).toHaveAttribute(
      'href',
      `/weddings/${WEDDING_ID}/site`,
    );
  });

  it('сайта нет: организатору — «Сайт ещё не подключён»', async () => {
    open({ site: null });
    expect(await screen.findByText('Сайт ещё не подключён')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Создать сайт' })).toBeNull();
  });

  it('сайта нет: администратор создаёт его с выбором дизайна', async () => {
    const api = open({
      site: null,
      me: meAs('PLATFORM_ADMIN'),
      extra: { [`POST ${API}`]: json(website(), 201) },
    });
    fireEvent.click(await button('Создать сайт'));
    expect(await screen.findByRole('heading', { name: 'Приветствие' })).toBeInTheDocument();
    expect(await api.sent(`POST ${API}`)).toEqual({ frontendKey: 'dolce-vita' });
  });
});

describe('Сайт: правка раздела', () => {
  it('поля по схеме; сохранение отправляет тексты языка и версию', async () => {
    const api = open({
      extra: {
        [`PUT ${API}/sections/welcome`]: json(
          section('welcome', { version: 1, translations: { ru: { nameFirst: 'Анна' } } }),
        ),
      },
    });
    const name = await screen.findByLabelText(/^Первое имя/);
    // у обоих имён лимит 40
    expect(screen.getAllByText('0 / 40')).toHaveLength(2);
    fireEvent.change(name, { target: { value: 'Анна' } });
    expect(screen.getByText('4 / 40')).toBeInTheDocument();
    expect(screen.getByText('Есть несохранённые изменения')).toBeInTheDocument();

    fireEvent.click(await button('Сохранить раздел'));
    expect(await screen.findByText('Сохранено')).toBeInTheDocument();
    expect(await api.sent(`PUT ${API}/sections/welcome`)).toEqual({
      version: 0,
      content: {},
      translations: { ru: { nameFirst: 'Анна' } },
    });
  });

  it('ошибка лимита показывается у поля, запрос не уходит', async () => {
    const api = open();
    fireEvent.change(await screen.findByLabelText(/^Первое имя/), {
      target: { value: 'А'.repeat(41) },
    });
    fireEvent.click(await button('Сохранить раздел'));
    expect(await screen.findByText('Не длиннее 40 символов')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Первое имя/)).toHaveAttribute('aria-invalid', 'true');
    expect(api.requests.some((request) => request.method === 'PUT')).toBe(false);
  });

  it('обновление данных посреди правки не меняет версию: чужое сохранение даст 409', async () => {
    const api = stubApi({
      [ME]: json(meAs('PLANNER')),
      [GET]: json(website()),
      [`PUT ${API}/sections/welcome`]: failure(409),
    });
    const client = renderAt(PAGE);
    fireEvent.change(await screen.findByLabelText(/^Первое имя/), { target: { value: 'Анна' } });
    // другой участник сохранил раздел, данные перезапросились (например, при возврате в окно)
    api.handlers[GET] = json(
      website({}, { welcome: { version: 3, translations: { ru: { nameSecond: 'Пётр' } } } }),
    );
    await client.refetchQueries();
    fireEvent.click(await button('Сохранить раздел'));
    expect(
      await screen.findByText(/Раздел только что изменил другой участник/),
    ).toBeInTheDocument();
    expect(await api.sent(`PUT ${API}/sections/welcome`)).toMatchObject({ version: 0 });
  });

  it('409 — «Загрузить свежую версию» берёт раздел с сервера', async () => {
    const api = open({ extra: { [`PUT ${API}/sections/welcome`]: failure(409) } });
    fireEvent.change(await screen.findByLabelText(/^Первое имя/), { target: { value: 'Анна' } });
    fireEvent.click(await button('Сохранить раздел'));
    expect(
      await screen.findByText(/Раздел только что изменил другой участник/),
    ).toBeInTheDocument();

    api.handlers[GET] = json(
      website({}, { welcome: { version: 2, translations: { ru: { nameFirst: 'Мария' } } } }),
    );
    fireEvent.click(await button('Загрузить свежую версию'));
    await waitFor(() => expect(screen.getByLabelText(/^Первое имя/)).toHaveValue('Мария'));
  });
});

describe('Сайт: блоки', () => {
  const openSchedule = async () => {
    fireEvent.click(await button(/^Расписание/));
    return screen.findByRole('group', { name: /События/ });
  };

  it('добавить событие: блок раскрыт, есть время, название и выбор картинки', async () => {
    open();
    await openSchedule();
    fireEvent.click(await button('+ Добавить событие'));
    expect(await screen.findByLabelText(/^Время/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Название/)).toBeInTheDocument();
    const pictures = screen.getByRole('radiogroup', { name: 'Картинка' });
    fireEvent.click(within(pictures).getByLabelText('Кольца'));
    expect(within(pictures).getByLabelText('Кольца')).toBeChecked();
    expect(screen.getByText('1 из 15')).toBeInTheDocument();
  });

  it('выше / ниже меняют порядок, удаление — с подтверждением', async () => {
    const second = '44444444-4444-4444-8444-444444444444';
    const api = open({
      site: website(
        {},
        {
          schedule: {
            content: {
              events: [
                { id: EVENT_ID, time: '16:00', illustration: null },
                { id: second, time: '18:00', illustration: null },
              ],
            },
            translations: {
              ru: {
                events: { [EVENT_ID]: { title: 'Церемония' }, [second]: { title: 'Ужин' } },
              },
            },
          },
        },
      ),
      extra: { [`PUT ${API}/sections/schedule`]: json(section('schedule', { version: 1 })) },
    });
    await openSchedule();
    fireEvent.click(await button('Выше: 18:00 · Ужин'));
    fireEvent.click(await button('Удалить: 16:00 · Церемония'));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Удалить' }),
    );
    fireEvent.click(await button('Сохранить раздел'));

    await waitFor(async () =>
      expect(await api.sent(`PUT ${API}/sections/schedule`)).toEqual({
        version: 0,
        content: { events: [{ id: second, time: '18:00', illustration: null }] },
        translations: { ru: { events: { [second]: { title: 'Ужин' } } } },
      }),
    );
  });

  it('на другом языке — текст основного языка под полем и отметка «нет перевода»', async () => {
    open({ site: website({ languages: ['ru', 'en'] }, READY) });
    await openSchedule();
    fireEvent.click(await button(/^английский/));
    expect(await screen.findByText('нет перевода')).toBeInTheDocument();
    fireEvent.click(await button('16:00 · Церемония'));
    expect(screen.getByText('Церемония', { selector: '[lang="ru"]' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Название/)).toHaveAttribute('lang', 'en');
  });
});

describe('Сайт: публикация', () => {
  it('незаполненное — списком; строка ведёт к разделу', async () => {
    open();
    fireEvent.click(await button('Опубликовать'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Осталось заполнить')).toBeInTheDocument();
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Место · Точки на карте: нужно хотя бы 1' }),
    );
    expect(await screen.findByRole('heading', { name: 'Место' })).toBeInTheDocument();
  });

  it('всё заполнено — публикация и праздничный момент после первой', async () => {
    const api = open({
      site: website({}, READY),
      extra: {
        [`POST ${API}/publish`]: json(
          website(
            {
              status: 'PUBLISHED',
              publicationCount: 1,
              lastPublishedAt: '2026-12-10T10:00:00.000Z',
              hasUnpublishedChanges: false,
            },
            READY,
          ),
        ),
      },
    });
    fireEvent.click(await button('Опубликовать'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/wedding\.example\.test/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Опубликовать' }));

    expect(await screen.findByText('Сайт открыт для гостей')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'https://wedding.example.test' })).toHaveAttribute(
      'target',
      '_blank',
    );
    expect(api.requests.some((request) => request.url.endsWith('/publish'))).toBe(true);
    fireEvent.click(await button('Готово'));
    expect(await screen.findByText('Опубликован 10 декабря')).toBeInTheDocument();
  });

  it('несохранённые правки — сначала сохранить', async () => {
    open({ site: website({}, READY) });
    fireEvent.change(await screen.findByLabelText(/^Первое имя/), { target: { value: 'Мария' } });
    fireEvent.click(await button('Опубликовать'));
    expect(await screen.findByText('Сначала сохраните изменения')).toBeInTheDocument();
  });

  it('предпросмотр открывает новую вкладку с адресом из API', async () => {
    const tab = { opener: {}, location: { href: '' }, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    const url = 'https://wedding.example.test/preview?key=test-token';
    open({
      extra: {
        [`POST ${API}/preview-key`]: json({
          key: 'test-token',
          expiresAt: '2026-12-10T10:15:00.000Z',
          url,
        }),
      },
    });
    fireEvent.click(await button('Предпросмотр'));
    await waitFor(() => expect(tab.location.href).toBe(url));
    expect(tab.opener).toBeNull();
  });

  it('без права публикации кнопки «Опубликовать» нет', async () => {
    const me = meAs('PLANNER');
    me.weddings[0]!.permissions = me.weddings[0]!.permissions.filter((p) => p !== 'site.publish');
    open({ me });
    expect(await button('Предпросмотр')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Опубликовать' })).toBeNull();
  });
});

describe('Сайт: блок «Адреса»', () => {
  const DOMAINS = `${API}/domains`;
  const SUB = '44444444-4444-4444-8444-444444444444';
  const OWN = '55555555-5555-4555-8555-555555555555';
  const domain = (over: Partial<Domain>): Domain => ({
    id: SUB,
    hostname: 'anna.example.test',
    kind: 'SUBDOMAIN',
    isPrimary: true,
    verifiedAt: '2026-12-11T10:00:00.000Z',
    url: 'https://anna.example.test',
    ...over,
  });
  const list = (domains: Domain[], baseDomain: string | null = 'example.test') =>
    json({
      domains,
      baseDomain,
      dnsTarget: { cname: baseDomain, addresses: baseDomain ? ['192.0.2.10'] : [] },
    });
  const own = domain({
    id: OWN,
    hostname: 'anna-i-petr.example.test',
    kind: 'CUSTOM',
    isPrimary: false,
    verifiedAt: null,
    url: 'https://anna-i-petr.example.test',
  });
  const region = () => screen.findByRole('region', { name: 'Адреса' });

  it('организатор видит адреса и пометки, но не меняет их', async () => {
    open({ extra: { [`GET ${DOMAINS}`]: list([domain({}), own]) } });
    const block = await region();
    expect(await within(block).findByRole('link', { name: 'anna.example.test' })).toHaveAttribute(
      'href',
      'https://anna.example.test',
    );
    expect(within(block).getByText('основной')).toBeInTheDocument();
    expect(within(block).getByText('ждёт проверки')).toBeInTheDocument();
    expect(within(block).queryByRole('button')).toBeNull();
    expect(within(block).queryByLabelText('Свой домен')).toBeNull();
  });

  it('администратор добавляет свой домен и видит, какую запись DNS создать', async () => {
    const api = open({
      me: meAs('PLATFORM_ADMIN'),
      extra: {
        [`GET ${DOMAINS}`]: list([domain({})]),
        [`POST ${DOMAINS}`]: json(own, 201),
      },
    });
    const block = await region();
    expect(await within(block).findByText('example.test')).toBeInTheDocument();
    fireEvent.change(within(block).getByLabelText('Свой домен'), {
      target: { value: ' anna-i-petr.example.test ' },
    });
    fireEvent.click(within(block).getByRole('button', { name: 'Добавить адрес' }));
    await waitFor(async () =>
      expect(await api.sent(`POST ${DOMAINS}`)).toEqual({ hostname: 'anna-i-petr.example.test' }),
    );
  });

  it('проверка: «запись не найдена»; основным — после предупреждения о ссылках', async () => {
    const verified = { ...own, verifiedAt: '2026-12-11T11:00:00.000Z' };
    const api = open({
      me: meAs('PLATFORM_ADMIN'),
      extra: {
        [`GET ${DOMAINS}`]: list([
          domain({}),
          own,
          { ...verified, id: SUB.replace('4444', '6666'), hostname: 'old.example.test' },
        ]),
        [`POST ${DOMAINS}/${OWN}/verify`]: json({ ok: false, problem: 'NOT_FOUND', domain: own }),
        [`POST ${DOMAINS}/${SUB.replace('4444', '6666')}/primary`]: json({
          ...verified,
          isPrimary: true,
        }),
      },
    });
    const block = await region();
    fireEvent.click(
      await within(block).findByRole('button', { name: 'Проверить: anna-i-petr.example.test' }),
    );
    expect(await within(block).findByText(/Запись DNS не найдена/)).toBeInTheDocument();

    fireEvent.click(
      within(block).getByRole('button', { name: 'Сделать основным: old.example.test' }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(
      'Ссылки приглашений поменяются; старые продолжат работать и будут вести на новый адрес.',
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сделать основным' }));
    await waitFor(() =>
      expect(
        api.requests.some(
          (request) => request.url.endsWith(`/primary`) && request.method === 'POST',
        ),
      ).toBe(true),
    );
  });

  it('домен платформы не задан — подсказка администратору', async () => {
    open({ me: meAs('PLATFORM_ADMIN'), extra: { [`GET ${DOMAINS}`]: list([], null) } });
    expect(await screen.findByText(/Домен платформы не задан/)).toBeInTheDocument();
  });
});
