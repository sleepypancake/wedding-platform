import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Album, MeResponse, Photo, WeddingModule } from '@wedding/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  failure,
  json,
  meAs,
  noContent,
  renderAt,
  stubApi,
  unreachable,
  weddingAs,
  WEDDING_ID,
} from '@/test-utils';

const API = `/api/weddings/${WEDDING_ID}`;
const BASE = `/weddings/${WEDDING_ID}/gallery`;
const ME = 'GET /api/auth/me';
const ALBUMS = `GET ${API}/albums`;
const A1 = '11111111-1111-4111-8111-111111111111';
const A2 = '22222222-2222-4222-8222-222222222222';
const P1 = '00000000-0000-4000-8000-000000000001';
const P2 = '00000000-0000-4000-8000-000000000002';

const album = (id: string, name: string, over: Partial<Album> = {}): Album => ({
  id,
  name,
  visibility: 'PUBLIC',
  hasPassword: false,
  sortOrder: 1,
  photoCount: 0,
  pendingCount: 0,
  createdAt: '2026-01-01T00:00:00Z',
  ...over,
});

const photo = (id: string, over: Partial<Photo> = {}): Photo => ({
  id,
  albumId: A1,
  status: 'APPROVED',
  uploadedAt: '2026-01-01T00:00:00Z',
  width: 300,
  height: 200,
  mimeType: 'image/jpeg',
  sizeBytes: 2048,
  thumbUrl: `/media/${id}/thumb`,
  displayUrl: `/media/${id}/display`,
  uploadedBy: null,
  ...over,
});

const mod = (key: WeddingModule['moduleKey'], enabled: boolean, albumId: string | null = null) =>
  json({ moduleKey: key, enabled, config: key === 'GUEST_UPLOADS' ? { albumId } : {} });

const modules = (gallery = true, guests = true, albumId: string | null = null) => ({
  [`GET ${API}/modules/GALLERY`]: mod('GALLERY', gallery),
  [`GET ${API}/modules/GUEST_UPLOADS`]: mod('GUEST_UPLOADS', guests, albumId),
});

const CEREMONY = album(A1, 'Церемония', { photoCount: 3, pendingCount: 2, sortOrder: 1 });
const BANQUET = album(A2, 'Банкет', {
  visibility: 'INVITATION_ONLY',
  hasPassword: false,
  sortOrder: 2,
});

function open(
  path: string,
  extra: Parameters<typeof stubApi>[0] = {},
  me: MeResponse = meAs('PLANNER'),
) {
  const api = stubApi({
    [ME]: json(me),
    [ALBUMS]: json([CEREMONY, BANQUET]),
    ...modules(),
    ...extra,
  });
  renderAt(path);
  return api;
}

const withoutGallery: MeResponse = {
  ...meAs('PLANNER'),
  weddings: [
    {
      ...weddingAs('PLANNER'),
      permissions: weddingAs('PLANNER').permissions.filter((item) => item !== 'gallery.manage'),
    },
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Фото: доступ', () => {
  it('раздел виден тем, у кого есть право, и открывается списком альбомов', async () => {
    open(BASE);

    expect(await screen.findByRole('heading', { name: 'Фото' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Фото' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Церемония' })).toBeInTheDocument();
  });

  it('без права вкладки нет, а страница по адресу говорит «Нет доступа»', async () => {
    open(BASE, {}, withoutGallery);

    expect(await screen.findByRole('alert')).toHaveTextContent('Нет доступа');
    expect(screen.queryByRole('link', { name: 'Фото' })).not.toBeInTheDocument();
  });
});

describe('Фото: счётчик на вкладке', () => {
  it('число ждущих проверки видно на вкладке и на других страницах свадьбы', async () => {
    open(`/weddings/${WEDDING_ID}/guests`, { [`GET ${API}/households`]: json([]) });

    const tab = await screen.findByRole('link', { name: /^Фото/ });
    await waitFor(() => expect(within(tab).getByLabelText('ждут проверки: 2')).toBeInTheDocument());
  });

  it('когда проверять нечего, числа нет', async () => {
    open(BASE, { [ALBUMS]: json([BANQUET]) });

    const tab = await screen.findByRole('link', { name: /^Фото/ });
    await screen.findByRole('link', { name: 'Банкет' });
    expect(within(tab).queryByLabelText(/ждут проверки/)).not.toBeInTheDocument();
  });
});

describe('Фото: список альбомов', () => {
  it('показывает видимость, пароль, число фото и очередь проверки', async () => {
    open(BASE, {
      [ALBUMS]: json([
        CEREMONY,
        album(A2, 'Банкет', { visibility: 'PUBLIC', hasPassword: true, sortOrder: 2 }),
      ]),
    });

    const ceremony = (await screen.findByRole('link', { name: 'Церемония' })).closest('li')!;
    expect(ceremony).toHaveTextContent('Открыт всем');
    expect(ceremony).toHaveTextContent('фото: 3');
    expect(ceremony).toHaveTextContent('ждут проверки: 2');
    expect(screen.getByText('с паролем', { exact: false })).toBeInTheDocument();
    // число и на вкладке, и рядом со ссылкой на очередь
    expect(screen.getAllByLabelText('ждут проверки: 2')).toHaveLength(2);
    expect(screen.getByRole('link', { name: /Очередь проверки/ })).toHaveAttribute(
      'href',
      `${BASE}/queue`,
    );
  });

  it('пустой список и сбой API понятно объяснены', async () => {
    open(BASE, { [ALBUMS]: json([]) });
    expect(await screen.findByText('Альбомов пока нет')).toBeInTheDocument();

    vi.unstubAllGlobals();
    open(BASE, { [ALBUMS]: unreachable });
    expect(await screen.findByText('API недоступен')).toBeInTheDocument();
  });

  it('создаёт альбом: название, видимость и пароль уходят в API', async () => {
    const api = open(BASE, { [`POST ${API}/albums`]: json(album(A2, 'Новый'), 201) });
    fireEvent.click(await screen.findByRole('button', { name: 'Создать альбом' }));

    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Новый' } });
    fireEvent.change(screen.getByLabelText(/Пароль/), { target: { value: 'test-secret' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(async () =>
      expect(await api.sent(`POST ${API}/albums`)).toEqual({
        name: 'Новый',
        visibility: 'PUBLIC',
        password: 'test-secret',
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('пустое название и короткий пароль не отправляются', async () => {
    const api = open(BASE);
    fireEvent.click(await screen.findByRole('button', { name: 'Создать альбом' }));

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(await screen.findByText(/Название: от 1/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Новый' } });
    fireEvent.change(screen.getByLabelText(/Пароль/), { target: { value: 'abc' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText(/Пароль: от 4/)).toBeInTheDocument();
    expect(api.requests.some((request) => request.method === 'POST')).toBe(false);
  });

  it('у закрытого альбома поля пароля нет', async () => {
    open(BASE);
    fireEvent.click(await screen.findByRole('button', { name: 'Создать альбом' }));

    fireEvent.change(screen.getByLabelText('Кто видит альбом'), {
      target: { value: 'PRIVATE' },
    });

    expect(screen.queryByLabelText(/Пароль/)).not.toBeInTheDocument();
  });

  it('смена видимости на закрытую снимает пароль', async () => {
    const protectedAlbum = album(A1, 'Церемония', { hasPassword: true });
    const api = open(BASE, {
      [ALBUMS]: json([protectedAlbum]),
      [`PATCH ${API}/albums/${A1}`]: json(protectedAlbum),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Изменить: Церемония' }));

    fireEvent.change(screen.getByLabelText('Кто видит альбом'), {
      target: { value: 'INVITATION_ONLY' },
    });
    expect(screen.getByText(/при сохранении он будет снят/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(async () =>
      expect(await api.sent(`PATCH ${API}/albums/${A1}`)).toEqual({
        name: 'Церемония',
        visibility: 'INVITATION_ONLY',
        password: null,
      }),
    );
  });

  it('убрать пароль галочкой; пустое поле пароля его не меняет', async () => {
    const protectedAlbum = album(A1, 'Церемония', { hasPassword: true });
    const api = open(BASE, {
      [ALBUMS]: json([protectedAlbum]),
      [`PATCH ${API}/albums/${A1}`]: json(protectedAlbum),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Изменить: Церемония' }));
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    await waitFor(async () =>
      expect(await api.sent(`PATCH ${API}/albums/${A1}`)).toEqual({
        name: 'Церемония',
        visibility: 'PUBLIC',
      }),
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Изменить: Церемония' }));
    fireEvent.click(screen.getByLabelText('Убрать пароль'));
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(async () =>
      expect(await api.sent(`PATCH ${API}/albums/${A1}`)).toEqual({
        name: 'Церемония',
        visibility: 'PUBLIC',
        password: null,
      }),
    );
  });

  it('порядок: «Ниже» отправляет полный новый список, крайние кнопки выключены', async () => {
    const api = open(BASE, { [`POST ${API}/albums/reorder`]: json([BANQUET, CEREMONY]) });

    expect(await screen.findByRole('button', { name: 'Выше: Церемония' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Ниже: Банкет' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Ниже: Церемония' }));

    await waitFor(async () =>
      expect(await api.sent(`POST ${API}/albums/reorder`)).toEqual({ albumIds: [A2, A1] }),
    );
  });

  it('предел альбомов: понятное сообщение, окно остаётся открытым', async () => {
    open(BASE, { [`POST ${API}/albums`]: failure(409) });
    fireEvent.click(await screen.findByRole('button', { name: 'Создать альбом' }));

    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Ещё один' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText('Достигнут предел альбомов')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('удаление просит подтверждения и называет число фото', async () => {
    const api = open(BASE, { [`DELETE ${API}/albums/${A1}`]: noContent });
    fireEvent.click(await screen.findByRole('button', { name: 'Удалить: Церемония' }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('вместе со всеми фото (5)');
    expect(api.requests.some((request) => request.method === 'DELETE')).toBe(false);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }));

    await waitFor(() =>
      expect(api.requests.some((request) => request.method === 'DELETE')).toBe(true),
    );
  });

  it('ошибка удаления остаётся в окне', async () => {
    open(BASE, { [`DELETE ${API}/albums/${A1}`]: failure(404) });
    fireEvent.click(await screen.findByRole('button', { name: 'Удалить: Церемония' }));

    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Удалить' }),
    );

    expect(await screen.findByText(/Запись не найдена/)).toBeInTheDocument();
  });
});

describe('Фото: что включено', () => {
  it('пара видит состояние, но включает администратор платформы', async () => {
    open(BASE, { ...modules(true, false) });

    expect(await screen.findByText('выключено')).toBeInTheDocument();
    expect(screen.getAllByText('Включает администратор платформы')).toHaveLength(2);
    expect(
      screen.queryByRole('button', { name: 'Включить: Фото от гостей' }),
    ).not.toBeInTheDocument();
  });

  it('администратор платформы включает модуль', async () => {
    const api = open(
      BASE,
      {
        ...modules(true, false),
        [`PUT ${API}/modules/GUEST_UPLOADS`]: mod('GUEST_UPLOADS', true),
      },
      meAs('PLATFORM_ADMIN'),
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Включить: Фото от гостей' }));

    await waitFor(async () =>
      expect(await api.sent(`PUT ${API}/modules/GUEST_UPLOADS`)).toEqual({ enabled: true }),
    );
  });

  it('пара выбирает альбом для фото гостей', async () => {
    const api = open(BASE, {
      [`PUT ${API}/modules/GUEST_UPLOADS`]: mod('GUEST_UPLOADS', true, A2),
    });

    fireEvent.change(await screen.findByLabelText('Альбом для фото от гостей'), {
      target: { value: A2 },
    });

    await waitFor(async () =>
      expect(await api.sent(`PUT ${API}/modules/GUEST_UPLOADS`)).toEqual({
        config: { albumId: A2 },
      }),
    );
  });

  it('сброс выбора отправляет null', async () => {
    const api = open(BASE, {
      ...modules(true, true, A1),
      [`PUT ${API}/modules/GUEST_UPLOADS`]: mod('GUEST_UPLOADS', true, null),
    });

    fireEvent.change(await screen.findByLabelText('Альбом для фото от гостей'), {
      target: { value: '' },
    });

    await waitFor(async () =>
      expect(await api.sent(`PUT ${API}/modules/GUEST_UPLOADS`)).toEqual({
        config: { albumId: null },
      }),
    );
  });
});

describe('Фото: страница альбома', () => {
  const PHOTOS = `GET ${API}/albums/${A1}/photos`;
  const viewing = (photos: Photo[], extra: Parameters<typeof stubApi>[0] = {}) =>
    open(`${BASE}/albums/${A1}`, { [PHOTOS]: json(photos), ...extra });

  it('показывает фото со статусом, автором, размером и ссылкой на оригинал', async () => {
    viewing([
      photo(P1),
      photo(P2, {
        status: 'PENDING',
        uploadedBy: { invitationId: A2, householdName: 'Семья Тестовых' },
        sizeBytes: 5 * 1024 ** 2,
      }),
    ]);

    expect(await screen.findByRole('heading', { name: 'Церемония' })).toBeInTheDocument();
    const second = (await screen.findByAltText('Фото 2')).closest(
      '[data-slot="card"]',
    ) as HTMLElement;
    expect(second).toHaveTextContent('Ждёт проверки');
    expect(second).toHaveTextContent('От гостей: Семья Тестовых');
    expect(second).toHaveTextContent('5.0 МБ');
    expect(screen.getByAltText('Фото 1')).toHaveAttribute('loading', 'lazy');
    expect(screen.getByAltText('Фото 1')).toHaveAttribute('width', '300');
    expect(screen.getByRole('link', { name: 'Скачать оригинал: Фото 2' })).toHaveAttribute(
      'href',
      `${API}/photos/${P2}/original`,
    );
  });

  it('пустой альбом', async () => {
    viewing([]);

    expect(await screen.findByText('В этом альбоме пока нет фото')).toBeInTheDocument();
  });

  it('несуществующий альбом: «Альбом не найден»', async () => {
    open(`${BASE}/albums/${A2.replace('2', '9')}`, {
      [`GET ${API}/albums/${A2.replace('2', '9')}/photos`]: failure(404),
    });

    expect(await screen.findByText('Альбом не найден')).toBeInTheDocument();
  });

  it('одобрить и отклонить: уходит статус', async () => {
    const api = viewing([photo(P1, { status: 'PENDING' })], {
      [`PATCH ${API}/photos/${P1}`]: json(photo(P1)),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Одобрить: Фото 1' }));
    await waitFor(async () =>
      expect(await api.sent(`PATCH ${API}/photos/${P1}`)).toEqual({ status: 'APPROVED' }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Отклонить: Фото 1' }));

    await waitFor(async () =>
      expect(await api.sent(`PATCH ${API}/photos/${P1}`)).toEqual({ status: 'REJECTED' }),
    );
  });

  it('у одобренного фото кнопки «Одобрить» нет', async () => {
    viewing([photo(P1)]);

    expect(await screen.findByAltText('Фото 1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Одобрить: Фото 1' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Отклонить: Фото 1' })).toBeInTheDocument();
  });

  it('перенос в другой альбом', async () => {
    const api = viewing([photo(P1)], { [`PATCH ${API}/photos/${P1}`]: json(photo(P1)) });

    fireEvent.change(await screen.findByLabelText('Перенести в альбом: Фото 1'), {
      target: { value: A2 },
    });

    await waitFor(async () =>
      expect(await api.sent(`PATCH ${API}/photos/${P1}`)).toEqual({ albumId: A2 }),
    );
  });

  it('удаление фото: подтверждение, затем запрос', async () => {
    const api = viewing([photo(P1)], { [`DELETE ${API}/photos/${P1}`]: noContent });
    fireEvent.click(await screen.findByRole('button', { name: 'Удалить: Фото 1' }));

    const dialog = await screen.findByRole('dialog');
    expect(api.requests.some((request) => request.method === 'DELETE')).toBe(false);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }));

    await waitFor(() =>
      expect(api.requests.some((request) => request.method === 'DELETE')).toBe(true),
    );
  });

  it('если галерея выключена, загрузка закрыта и это объяснено', async () => {
    open(`${BASE}/albums/${A1}`, { [PHOTOS]: json([]), ...modules(false, false) });

    expect(await screen.findByText(/Галерея выключена, загрузка недоступна/)).toBeInTheDocument();
    expect(screen.getByLabelText('Загрузить фото')).toBeDisabled();
  });
});

// Заглушка XMLHttpRequest: прогресс и ответ задаёт тест
class FakeXhr {
  static instances: FakeXhr[] = [];
  static statuses: number[] = [];
  upload: { onprogress: ((event: ProgressEvent) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  onabort: (() => void) | null = null;
  status = 0;
  responseText = '';
  url = '';
  headers: Record<string, string> = {};
  body: Blob | null = null;
  constructor() {
    FakeXhr.instances.push(this);
  }
  open(_method: string, url: string) {
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  abort() {}
  send(body: Blob) {
    this.body = body;
    setTimeout(() => {
      this.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 2 } as ProgressEvent);
      const status = FakeXhr.statuses.shift() ?? 201;
      if (status === 0) return this.onerror?.();
      this.status = status;
      this.responseText = JSON.stringify(photo(P1));
      this.onload?.();
    }, 0);
  }
}

describe('Фото: загрузка в альбом', () => {
  const PHOTOS = `GET ${API}/albums/${A1}/photos`;
  const jpeg = (name: string) => new File([new Uint8Array(10)], name, { type: 'image/jpeg' });
  const choose = async (files: File[]) =>
    fireEvent.change(await screen.findByLabelText('Загрузить фото'), { target: { files } });

  afterEach(() => {
    FakeXhr.instances = [];
    FakeXhr.statuses = [];
  });

  it('несколько файлов уходят по одному на адрес альбома, потом список обновляется', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    const api = open(`${BASE}/albums/${A1}`, { [PHOTOS]: json([]) });

    await choose([jpeg('a.jpg'), jpeg('b.jpg')]);

    expect(await screen.findByText('Загружено фото: 2')).toBeInTheDocument();
    expect(FakeXhr.instances).toHaveLength(2);
    expect(FakeXhr.instances[0]!.url).toBe(`${API}/albums/${A1}/photos`);
    expect(FakeXhr.instances[0]!.headers['content-type']).toBe('image/jpeg');
    expect(
      api.requests.filter((request) => request.url.endsWith('/photos')).length,
    ).toBeGreaterThan(1);
  });

  it('ошибки по каждому файлу, повтор отправляет файл снова', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    FakeXhr.statuses = [422, 0, 201];
    open(`${BASE}/albums/${A1}`, { [PHOTOS]: json([]) });

    await choose([jpeg('doc.jpg'), jpeg('ok.jpg')]);

    expect(await screen.findByText(/Подходят только JPEG, PNG и WebP/)).toBeInTheDocument();
    expect(await screen.findByText('Нет связи с API. Попробуйте ещё раз')).toBeInTheDocument();
    // «не фото» повторять бессмысленно, сеть — можно
    const buttons = screen.getAllByRole('button', { name: 'Повторить' });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]!);

    expect(await screen.findByText('Загружено фото: 1')).toBeInTheDocument();
  });

  it('слишком большой файл не отправляется', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    open(`${BASE}/albums/${A1}`, { [PHOTOS]: json([]) });
    const big = new File([new Uint8Array(21 * 1024 ** 2)], 'big.jpg', { type: 'image/jpeg' });

    await choose([big]);

    expect(await screen.findByText('Файл больше 20 МБ')).toBeInTheDocument();
    expect(FakeXhr.instances).toHaveLength(0);
  });

  it('предел или выключенная галерея (409) закрывают остальные файлы', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    FakeXhr.statuses = [409];
    open(`${BASE}/albums/${A1}`, { [PHOTOS]: json([]) });

    await choose([jpeg('a.jpg'), jpeg('b.jpg')]);

    await waitFor(() =>
      expect(screen.getAllByText('Галерея выключена или достигнут предел свадьбы')).toHaveLength(2),
    );
    expect(FakeXhr.instances).toHaveLength(1);
  });
});

describe('Фото: очередь проверки', () => {
  const QUEUE = `GET ${API}/photos`;
  const pending = (id: string, over: Partial<Photo> = {}) =>
    photo(id, {
      status: 'PENDING',
      uploadedBy: { invitationId: A2, householdName: 'Семья Тестовых' },
      ...over,
    });

  it('показывает фото с названием альбома и счётчиком', async () => {
    open(`${BASE}/queue`, { [QUEUE]: json([pending(P1), pending(P2, { albumId: A2 })]) });

    expect(await screen.findByText('Ждут проверки: 2')).toBeInTheDocument();
    expect(screen.getByText('Альбом: Церемония')).toBeInTheDocument();
    expect(screen.getByText('Альбом: Банкет')).toBeInTheDocument();
    expect(screen.getAllByText(/От гостей: Семья Тестовых/)).toHaveLength(2);
    // здесь переносить не нужно: решение — одобрить или отклонить
    expect(screen.queryByLabelText(/Перенести/)).not.toBeInTheDocument();
  });

  it('пусто — понятное сообщение', async () => {
    open(`${BASE}/queue`, { [QUEUE]: json([]) });

    expect(await screen.findByText('Новых фото на проверке нет')).toBeInTheDocument();
  });

  it('одобрить и отклонить, после чего очередь и счётчики перечитываются', async () => {
    const queue = [pending(P1)];
    const api = open(`${BASE}/queue`, {
      [QUEUE]: () => Response.json(queue),
      [`PATCH ${API}/photos/${P1}`]: () => {
        queue.length = 0;
        return Response.json(photo(P1));
      },
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Одобрить: Фото 1' }));

    expect(await screen.findByText('Новых фото на проверке нет')).toBeInTheDocument();
    expect(await api.sent(`PATCH ${API}/photos/${P1}`)).toEqual({ status: 'APPROVED' });
    expect(
      api.requests.filter((request) => request.method === 'GET' && request.url.endsWith('/albums'))
        .length,
    ).toBeGreaterThan(1);
  });

  it('ошибка решения показывается', async () => {
    open(`${BASE}/queue`, {
      [QUEUE]: json([pending(P1)]),
      [`PATCH ${API}/photos/${P1}`]: failure(404),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Отклонить: Фото 1' }));

    expect(await screen.findByText(/Запись не найдена/)).toBeInTheDocument();
  });

  it('без права доступа очередь закрыта', async () => {
    open(`${BASE}/queue`, {}, withoutGallery);

    expect(await screen.findByRole('alert')).toHaveTextContent('Нет доступа');
  });
});
