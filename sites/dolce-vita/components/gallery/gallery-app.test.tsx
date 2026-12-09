import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { GuestUploads, PublicAlbum, PublicAlbumPhotos } from '@wedding/contracts';
import { ALBUM_ACCESS_HEADER } from '@wedding/contracts';
import { TOKEN_STORAGE_KEY, type FetchLike, type UploadTransport } from '@wedding/site-kit';
import { describe, expect, it, vi } from 'vitest';
import { GalleryApp } from './gallery-app';

const TOKEN = 'T'.repeat(43);
const A1 = '11111111-1111-4111-8111-111111111111';
const A2 = '22222222-2222-4222-8222-222222222222';
const photo = (n: number) => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  width: 300,
  height: 200,
  thumbUrl: `/media/t${n}`,
  displayUrl: `/media/d${n}`,
});
const album = (over: Partial<PublicAlbum> = {}): PublicAlbum => ({
  id: A1,
  name: 'Церемония',
  visibility: 'PUBLIC',
  locked: false,
  photoCount: 3,
  ...over,
});
const photos = (a: PublicAlbum, n = 3): PublicAlbumPhotos => ({
  album: a,
  photos: Array.from({ length: n }, (_, index) => photo(index + 1)),
  linksExpireAt: new Date(Date.now() + 15 * 60_000).toISOString(),
});

type Reply = { status: number; body?: unknown } | 'network-error';
type Handler = Reply | Reply[] | ((init: Parameters<FetchLike>[1]) => Reply);

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | undefined;
}

// Заглушка сайта свадьбы: ответы по адресу, ошибки сети и очередь ответов
function fakeSite(routes: Record<string, Handler>) {
  const calls: Call[] = [];
  const fetch: FetchLike = vi.fn(async (url, init) => {
    calls.push({
      url,
      method: init?.method ?? 'GET',
      headers: init?.headers ?? {},
      body: init?.body,
    });
    const handler = routes[`${init?.method ?? 'GET'} ${url}`];
    const reply: Reply = !handler
      ? { status: 404 }
      : typeof handler === 'function'
        ? handler(init)
        : Array.isArray(handler)
          ? handler.length > 1
            ? handler.shift()!
            : handler[0]!
          : handler;
    if (reply === 'network-error') throw new Error('offline');
    return { status: reply.status, json: async () => reply.body };
  });
  return { fetch, calls };
}

const uploadsReply = (over: Partial<GuestUploads> = {}): Reply => ({
  status: 200,
  body: { enabled: true, remaining: 28, items: [], ...over },
});

describe('страница галереи', () => {
  it('показывает открытый альбом: сетка с известными размерами и ленивой загрузкой', async () => {
    const a = album();
    const site = fakeSite({
      'GET /api/gallery/public': { status: 200, body: { albums: [a] } },
      [`GET /api/gallery/albums/${A1}`]: { status: 200, body: photos(a) },
    });

    render(<GalleryApp routeLocale="ru" fetch={site.fetch} />);

    const grid = await screen.findByRole('list', { name: 'Фотографии альбома' });
    const images = within(grid).getAllByRole('presentation', { hidden: true });
    expect(images).toHaveLength(3);
    expect(images[0]).toHaveAttribute('loading', 'lazy');
    expect(images[0]).toHaveAttribute('width', '300');
    expect(images[0]).toHaveAttribute('height', '200');
    expect(screen.getByRole('heading', { name: 'Церемония' })).toBeInTheDocument();
    // без токена гость ничего лишнего не шлёт и загрузки не видит
    expect(site.calls.every((call) => !('authorization' in call.headers))).toBe(true);
    expect(screen.queryByText('Добавьте свои фото')).not.toBeInTheDocument();
  });

  it('пустой список альбомов и пустой альбом — понятные сообщения', async () => {
    const empty = fakeSite({ 'GET /api/gallery/public': { status: 200, body: { albums: [] } } });
    const { unmount } = render(<GalleryApp routeLocale="ru" fetch={empty.fetch} />);
    expect(await screen.findByText('Пока здесь нет альбомов.')).toBeInTheDocument();
    unmount();

    const a = album({ photoCount: 0 });
    const site = fakeSite({
      'GET /api/gallery/public': { status: 200, body: { albums: [a] } },
      [`GET /api/gallery/albums/${A1}`]: { status: 200, body: photos(a, 0) },
    });
    render(<GalleryApp routeLocale="ru" fetch={site.fetch} />);
    expect(await screen.findByText('В этом альбоме пока нет фотографий.')).toBeInTheDocument();
  });

  it('просмотр фото: открытие, стрелки, Esc, фокус возвращается на фото', async () => {
    const a = album();
    const site = fakeSite({
      'GET /api/gallery/public': { status: 200, body: { albums: [a] } },
      [`GET /api/gallery/albums/${A1}`]: { status: 200, body: photos(a) },
    });
    render(<GalleryApp routeLocale="ru" fetch={site.fetch} />);

    const opener = await screen.findByRole('button', { name: 'Открыть фото 2 из 3' });
    opener.focus();
    fireEvent.click(opener);

    const dialog = screen.getByRole('dialog', { name: 'Просмотр фотографии' });
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', '/media/d2');
    expect(within(dialog).getByRole('button', { name: 'Закрыть' })).toHaveFocus();

    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', '/media/d3');
    expect(within(dialog).getByRole('button', { name: 'Следующее фото' })).toBeDisabled();
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', '/media/d1');
    expect(within(dialog).getByRole('button', { name: 'Предыдущее фото' })).toBeDisabled();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('просмотр фото: кнопки и свайп', async () => {
    const a = album();
    const site = fakeSite({
      'GET /api/gallery/public': { status: 200, body: { albums: [a] } },
      [`GET /api/gallery/albums/${A1}`]: { status: 200, body: photos(a) },
    });
    render(<GalleryApp routeLocale="ru" fetch={site.fetch} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Открыть фото 1 из 3' }));
    const dialog = screen.getByRole('dialog');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Следующее фото' }));
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', '/media/d2');
    // свайп влево — следующее, вправо — предыдущее, короткое движение ничего не меняет
    fireEvent.touchStart(dialog, { touches: [{ clientX: 300 }] });
    fireEvent.touchEnd(dialog, { changedTouches: [{ clientX: 100 }] });
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', '/media/d3');
    fireEvent.touchStart(dialog, { touches: [{ clientX: 100 }] });
    fireEvent.touchEnd(dialog, { changedTouches: [{ clientX: 120 }] });
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', '/media/d3');
    fireEvent.touchStart(dialog, { touches: [{ clientX: 100 }] });
    fireEvent.touchEnd(dialog, { changedTouches: [{ clientX: 300 }] });
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', '/media/d2');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Закрыть' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('несколько альбомов: переключение загружает фото выбранного', async () => {
    const a = album();
    const b = album({ id: A2, name: 'Банкет', photoCount: 1 });
    const site = fakeSite({
      'GET /api/gallery/public': { status: 200, body: { albums: [a, b] } },
      [`GET /api/gallery/albums/${A1}`]: { status: 200, body: photos(a) },
      [`GET /api/gallery/albums/${A2}`]: { status: 200, body: photos(b, 1) },
    });
    render(<GalleryApp routeLocale="ru" fetch={site.fetch} />);
    await screen.findByRole('button', { name: 'Открыть фото 1 из 3' });

    fireEvent.click(screen.getByRole('button', { name: 'Банкет (1)' }));

    expect(await screen.findByRole('button', { name: 'Открыть фото 1 из 1' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Банкет' })).toBeInTheDocument();
  });

  it('альбом с паролем: без отметки сразу форма; неверный пароль — понятная ошибка', async () => {
    const a = album({ locked: true });
    const site = fakeSite({
      'GET /api/gallery/public': { status: 200, body: { albums: [a] } },
      [`POST /api/gallery/albums/${A1}/unlock`]: { status: 404 },
    });
    render(<GalleryApp routeLocale="ru" fetch={site.fetch} />);

    const input = await screen.findByLabelText('Пароль');
    fireEvent.change(input, { target: { value: 'wrong-word' } });
    fireEvent.click(screen.getByRole('button', { name: 'Открыть альбом' }));

    expect(await screen.findByText(/Пароль не подошёл/)).toBeInTheDocument();
    // фото не запрашивались, пароль не сохранён
    expect(site.calls.some((call) => call.url.endsWith(`/albums/${A1}`))).toBe(false);
    expect(JSON.stringify({ ...window.sessionStorage })).not.toContain('wrong-word');
  });

  it('верный пароль: отметка сохраняется на вкладку, фото открываются, пароль нигде не хранится', async () => {
    const a = album({ locked: true });
    const site = fakeSite({
      'GET /api/gallery/public': { status: 200, body: { albums: [a] } },
      [`POST /api/gallery/albums/${A1}/unlock`]: {
        status: 200,
        body: { access: 'mark.value', expiresAt: new Date(Date.now() + 3_600_000).toISOString() },
      },
      [`GET /api/gallery/albums/${A1}`]: { status: 200, body: photos(a) },
    });
    render(<GalleryApp routeLocale="ru" fetch={site.fetch} />);

    fireEvent.change(await screen.findByLabelText('Пароль'), { target: { value: 'right-word' } });
    fireEvent.click(screen.getByRole('button', { name: 'Открыть альбом' }));

    expect(await screen.findByRole('button', { name: 'Открыть фото 1 из 3' })).toBeInTheDocument();
    const photosCall = site.calls.find((call) => call.url.endsWith(`/albums/${A1}`))!;
    expect(photosCall.headers[ALBUM_ACCESS_HEADER]).toBe('mark.value');
    expect(JSON.parse(site.calls.find((call) => call.url.endsWith('/unlock'))!.body!)).toEqual({
      password: 'right-word',
    });
    expect(JSON.stringify({ ...window.sessionStorage })).not.toContain('right-word');
  });

  it('сохранённая отметка пропускает форму; устаревшая — возвращает к форме', async () => {
    const a = album({ locked: true });
    window.sessionStorage.setItem(
      `wedding-album-access:${A1}`,
      JSON.stringify({
        access: 'old-mark',
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      }),
    );
    const site = fakeSite({
      'GET /api/gallery/public': { status: 200, body: { albums: [a] } },
      [`GET /api/gallery/albums/${A1}`]: { status: 404 },
    });

    render(<GalleryApp routeLocale="ru" fetch={site.fetch} />);

    // сервер отметку не принял: форма пароля, а не сообщение «не найдено»
    expect(await screen.findByLabelText('Пароль')).toBeInTheDocument();
    expect(window.sessionStorage.getItem(`wedding-album-access:${A1}`)).toBeNull();
  });

  it('со ссылкой-приглашением: токен читается из адреса, убирается из него и уходит заголовком', async () => {
    window.history.replaceState(null, '', `/ru/gallery#${TOKEN}`);
    const a = album({ visibility: 'INVITATION_ONLY' });
    const site = fakeSite({
      'GET /api/gallery/guest': { status: 200, body: { albums: [a] } },
      [`GET /api/gallery/albums/${A1}`]: { status: 200, body: photos(a) },
      'GET /api/guest/uploads': uploadsReply({ enabled: false }),
    });

    render(<GalleryApp routeLocale="ru" fetch={site.fetch} />);

    await screen.findByRole('button', { name: 'Открыть фото 1 из 3' });
    expect(window.location.hash).toBe('');
    expect(window.sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBe(TOKEN);
    expect(site.calls[0]).toMatchObject({ url: '/api/gallery/guest' });
    expect(site.calls[0]!.headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(site.calls.every((call) => !call.url.includes(TOKEN))).toBe(true);
  });

  it('ссылка не работает: открытые альбомы всё равно видны, токен забывается', async () => {
    window.sessionStorage.setItem(TOKEN_STORAGE_KEY, TOKEN);
    const a = album();
    const site = fakeSite({
      'GET /api/gallery/guest': { status: 404 },
      'GET /api/gallery/public': { status: 200, body: { albums: [a] } },
      [`GET /api/gallery/albums/${A1}`]: { status: 200, body: photos(a) },
    });

    render(<GalleryApp routeLocale="ru" fetch={site.fetch} />);

    expect(await screen.findByRole('button', { name: 'Открыть фото 1 из 3' })).toBeInTheDocument();
    expect(window.sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    expect(screen.queryByText('Добавьте свои фото')).not.toBeInTheDocument();
  });

  it('сбой сети: сообщение и повтор', async () => {
    const a = album();
    const site = fakeSite({
      'GET /api/gallery/public': ['network-error', { status: 200, body: { albums: [a] } }],
      [`GET /api/gallery/albums/${A1}`]: { status: 200, body: photos(a) },
    });
    render(<GalleryApp routeLocale="ru" fetch={site.fetch} />);

    expect(
      await screen.findByRole('heading', { name: 'Нет связи с сервером' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByRole('button', { name: 'Открыть фото 1 из 3' })).toBeInTheDocument();
  });

  it('ошибка сервера и лимит запросов показываются по-разному', async () => {
    const down = fakeSite({ 'GET /api/gallery/public': { status: 502 } });
    const { unmount } = render(<GalleryApp routeLocale="ru" fetch={down.fetch} />);
    expect(await screen.findByRole('heading', { name: 'Что-то пошло не так' })).toBeInTheDocument();
    unmount();

    const limited = fakeSite({ 'GET /api/gallery/public': { status: 429 } });
    render(<GalleryApp routeLocale="ru" fetch={limited.fetch} />);
    expect(
      await screen.findByRole('heading', { name: 'Слишком много попыток' }),
    ).toBeInTheDocument();
  });

  it('язык: из адреса, переключатель сохраняет выбор, страница на английском', async () => {
    const a = album({ photoCount: 0 });
    const site = fakeSite({
      'GET /api/gallery/public': { status: 200, body: { albums: [a] } },
      [`GET /api/gallery/albums/${A1}`]: { status: 200, body: photos(a, 0) },
    });
    render(<GalleryApp routeLocale="en" fetch={site.fetch} />);

    expect(await screen.findByText('There are no photos in this album yet.')).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('en');
    fireEvent.click(screen.getByRole('button', { name: 'Русский' }));
    expect(await screen.findByText('В этом альбоме пока нет фотографий.')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/ru/gallery');
  });
});

describe('загрузка фото гостем', () => {
  const setup = (uploads: Reply, extra: Record<string, Handler> = {}) => {
    window.sessionStorage.setItem(TOKEN_STORAGE_KEY, TOKEN);
    const a = album();
    return fakeSite({
      'GET /api/gallery/guest': { status: 200, body: { albums: [a] } },
      [`GET /api/gallery/albums/${A1}`]: { status: 200, body: photos(a) },
      'GET /api/guest/uploads': uploads,
      ...extra,
    });
  };
  const jpeg = (name = 'a.jpg') => new File([new Uint8Array(10)], name, { type: 'image/jpeg' });
  const choose = async (files: File[]) => {
    const input = (await screen.findByLabelText('Выбрать фото', {
      selector: 'input',
    })) as HTMLInputElement;
    fireEvent.change(input, { target: { files } });
  };
  const transport = (...statuses: number[]): UploadTransport => {
    const queue = [...statuses];
    return vi.fn(async ({ onProgress }) => {
      onProgress?.(0.5);
      const status = queue.shift() ?? 201;
      return { status, json: async () => ({ id: A1, status: 'PENDING' }) };
    });
  };

  it('нет блока загрузки, если модуль выключен', async () => {
    const site = setup(uploadsReply({ enabled: false }));
    render(<GalleryApp routeLocale="ru" fetch={site.fetch} />);

    await screen.findByRole('button', { name: 'Открыть фото 1 из 3' });
    await waitFor(() =>
      expect(site.calls.some((call) => call.url === '/api/guest/uploads')).toBe(true),
    );
    expect(screen.queryByText('Добавьте свои фото')).not.toBeInTheDocument();
  });

  it('показывает сколько ещё можно загрузить, форматы и свои фото со статусами', async () => {
    const site = setup(
      uploadsReply({
        remaining: 28,
        items: [
          {
            id: A1,
            status: 'PENDING',
            uploadedAt: 'x',
            width: 3,
            height: 2,
            thumbUrl: '/media/m1',
          },
          {
            id: A2,
            status: 'APPROVED',
            uploadedAt: 'x',
            width: 3,
            height: 2,
            thumbUrl: '/media/m2',
          },
          {
            id: '33333333-3333-4333-8333-333333333333',
            status: 'REJECTED',
            uploadedAt: 'x',
            width: 3,
            height: 2,
            thumbUrl: '/media/m3',
          },
        ],
      }),
    );
    render(<GalleryApp routeLocale="ru" fetch={site.fetch} />);

    expect(await screen.findByText('Можно загрузить ещё: 28')).toBeInTheDocument();
    expect(screen.getByText('JPEG, PNG или WebP, до 20 МБ каждое.')).toBeInTheDocument();
    expect(screen.getByText('На проверке')).toBeInTheDocument();
    expect(screen.getByText('Показано в альбоме')).toBeInTheDocument();
    expect(screen.getByText('Не принято')).toBeInTheDocument();
  });

  it('загрузка файла: уходит с токеном, потом список своих фото обновляется', async () => {
    const mine = {
      id: A1,
      status: 'PENDING',
      uploadedAt: 'x',
      width: 3,
      height: 2,
      thumbUrl: '/media/m1',
    };
    const site = setup([
      uploadsReply(),
      uploadsReply({ remaining: 27, items: [mine as never] }),
    ] as never);
    const send = transport(201);
    render(<GalleryApp routeLocale="ru" fetch={site.fetch} upload={send} />);

    await choose([jpeg()]);

    expect(await screen.findByText('Можно загрузить ещё: 27')).toBeInTheDocument();
    expect(screen.getByText('На проверке')).toBeInTheDocument();
    const request = vi.mocked(send).mock.calls[0]![0];
    expect(request.url).toBe('/api/guest/uploads');
    expect(request.headers.authorization).toBe(`Bearer ${TOKEN}`);
  });

  it('неподходящий файл и слишком большой: ошибка у каждого, остальные грузятся', async () => {
    const site = setup(uploadsReply());
    const send = transport(422, 201);
    render(<GalleryApp routeLocale="ru" fetch={site.fetch} upload={send} />);
    const big = new File([new Uint8Array(21 * 1024 ** 2)], 'big.jpg', { type: 'image/jpeg' });

    await choose([jpeg('doc.jpg'), big, jpeg('ok.jpg')]);

    expect(await screen.findByText('Подходят только фото JPEG, PNG или WebP.')).toBeInTheDocument();
    expect(screen.getByText('Файл слишком большой: не больше 20 МБ.')).toBeInTheDocument();
    // большой файл в сеть не уходит
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('сбой сервера: можно повторить отправку того же файла', async () => {
    const site = setup(uploadsReply());
    const send = vi.fn<UploadTransport>();
    send.mockResolvedValueOnce({ status: 429, json: async () => ({}) });
    send.mockResolvedValue({ status: 201, json: async () => ({}) });
    render(<GalleryApp routeLocale="ru" fetch={site.fetch} upload={send} />);

    await choose([jpeg()]);
    expect(await screen.findByText('Слишком много попыток. Подождите минуту.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));

    await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(
        screen.queryByText('Слишком много попыток. Подождите минуту.'),
      ).not.toBeInTheDocument(),
    );
  });

  it('предел достигнут: выбор файлов закрыт', async () => {
    const site = setup(uploadsReply({ remaining: 0 }));
    render(<GalleryApp routeLocale="ru" fetch={site.fetch} />);

    expect(await screen.findByText('Вы загрузили максимум фотографий.')).toBeInTheDocument();
    expect(screen.getByLabelText('Выбрать фото', { selector: 'input' })).toBeDisabled();
  });

  it('удаление своего фото: запрос с токеном и обновлённый список', async () => {
    const mine = {
      id: A1,
      status: 'PENDING',
      uploadedAt: 'x',
      width: 3,
      height: 2,
      thumbUrl: '/media/m1',
    };
    const site = setup(
      [
        uploadsReply({ items: [mine as never] }),
        uploadsReply({ remaining: 30, items: [] }),
      ] as never,
      { [`DELETE /api/guest/uploads/${A1}`]: { status: 204 } },
    );
    render(<GalleryApp routeLocale="ru" fetch={site.fetch} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Удалить ваше фото 1' }));

    expect(await screen.findByText('Фото удалено.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('На проверке')).not.toBeInTheDocument());
    const call = site.calls.find((candidate) => candidate.method === 'DELETE')!;
    expect(call.headers.authorization).toBe(`Bearer ${TOKEN}`);
  });

  it('не удалось удалить: сообщение, фото остаётся', async () => {
    const mine = {
      id: A1,
      status: 'PENDING',
      uploadedAt: 'x',
      width: 3,
      height: 2,
      thumbUrl: '/media/m1',
    };
    const site = setup(uploadsReply({ items: [mine as never] }), {
      [`DELETE /api/guest/uploads/${A1}`]: { status: 404 },
    });
    render(<GalleryApp routeLocale="ru" fetch={site.fetch} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Удалить ваше фото 1' }));

    expect(
      await screen.findByText('Не удалось удалить фото. Попробуйте ещё раз.'),
    ).toBeInTheDocument();
    expect(screen.getByText('На проверке')).toBeInTheDocument();
  });
});
