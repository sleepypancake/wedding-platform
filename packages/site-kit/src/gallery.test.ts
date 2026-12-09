import { ALBUM_ACCESS_HEADER } from '@wedding/contracts';
import { describe, expect, it, vi } from 'vitest';
import type { FetchLike } from './api.js';
import { createGalleryClient, type UploadTransport } from './gallery.js';

const TOKEN = 'a'.repeat(43);
const respond = (status: number, body: unknown = {}): FetchLike =>
  vi.fn(async () => ({ status, json: async () => body }));

describe('клиент галереи: альбомы и фото', () => {
  it('без токена идёт за открытыми альбомами, без заголовка авторизации', async () => {
    const fetch = respond(200, { albums: [] });

    const result = await createGalleryClient({ fetch }).albums(null);

    expect(result).toEqual({ kind: 'ok', data: { albums: [] } });
    const [url, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(url).toBe('/api/gallery/public');
    expect(init?.headers).toBeUndefined();
  });

  it('с токеном просит альбомы гостя: токен в заголовке, а не в адресе', async () => {
    const fetch = respond(200, { albums: [] });

    await createGalleryClient({ fetch }).albums(TOKEN);

    const [url, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(url).toBe('/api/gallery/guest');
    expect(url).not.toContain(TOKEN);
    expect(init?.headers).toEqual({ authorization: `Bearer ${TOKEN}` });
  });

  it('фото альбома: токен и отметка доступа — в заголовках', async () => {
    const fetch = respond(200, { photos: [] });

    await createGalleryClient({ fetch }).photos('album/1', { token: TOKEN, access: 'mark' });

    const [url, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(url).toBe('/api/gallery/albums/album%2F1');
    expect(init?.headers).toEqual({
      authorization: `Bearer ${TOKEN}`,
      [ALBUM_ACCESS_HEADER]: 'mark',
    });
  });

  it('пароль уходит в теле запроса, а не в адресе', async () => {
    const fetch = respond(200, { access: 'x', expiresAt: 'y' });

    await createGalleryClient({ fetch }).unlock('id1', 'secret-word');

    const [url, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(url).toBe('/api/gallery/albums/id1/unlock');
    expect(url).not.toContain('secret-word');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body ?? '')).toEqual({ password: 'secret-word' });
  });

  it.each([
    [404, 'not-found'],
    [409, 'conflict'],
    [413, 'too-large'],
    [422, 'unsupported'],
    [400, 'rejected'],
    [429, 'rate-limited'],
    [500, 'server-error'],
    [502, 'server-error'],
  ])('ответ %i — %s', async (status, kind) => {
    expect(await createGalleryClient({ fetch: respond(status) }).albums(null)).toEqual({ kind });
  });

  it('сбой сети и неразбираемый ответ — network-error', async () => {
    const failing: FetchLike = async () => {
      throw new Error('offline');
    };
    const broken: FetchLike = async () => ({
      status: 200,
      json: async () => {
        throw new SyntaxError('bad json');
      },
    });

    expect(await createGalleryClient({ fetch: failing }).albums(null)).toEqual({
      kind: 'network-error',
    });
    expect(await createGalleryClient({ fetch: broken }).albums(null)).toEqual({
      kind: 'network-error',
    });
  });

  it('удаление своего фото: успех — 204', async () => {
    const fetch = respond(204);

    const result = await createGalleryClient({ fetch }).deleteUpload(TOKEN, 'p1');

    expect(result).toEqual({ kind: 'ok', data: null });
    expect(vi.mocked(fetch).mock.calls[0]![1]?.method).toBe('DELETE');
    expect(await createGalleryClient({ fetch: respond(404) }).deleteUpload(TOKEN, 'p1')).toEqual({
      kind: 'not-found',
    });
  });
});

describe('клиент галереи: загрузка фото', () => {
  const file = new Blob(['x'], { type: 'image/jpeg' });
  const upload = (...statuses: (number | Error)[]): UploadTransport => {
    const queue = [...statuses];
    return vi.fn(async ({ onProgress }) => {
      onProgress?.(0.5);
      const next = queue.shift() ?? 201;
      if (next instanceof Error) throw next;
      return { status: next, json: async () => ({ id: 'photo-1', status: 'PENDING' }) };
    });
  };
  const client = (transport: UploadTransport, retries = 2) =>
    createGalleryClient({
      fetch: respond(200),
      upload: transport,
      retries,
      retryDelayMs: () => 0,
    });

  it('отправляет файл с токеном в заголовке и сообщает о ходе', async () => {
    const transport = upload(201);
    const onProgress = vi.fn();

    const result = await client(transport).uploadPhoto(TOKEN, file, { onProgress });

    expect(result).toEqual({ kind: 'ok', data: { id: 'photo-1', status: 'PENDING' } });
    const request = vi.mocked(transport).mock.calls[0]![0];
    expect(request.url).toBe('/api/guest/uploads');
    expect(request.headers).toEqual({
      authorization: `Bearer ${TOKEN}`,
      'content-type': 'image/jpeg',
    });
    expect(request.body).toBe(file);
    expect(onProgress).toHaveBeenCalledWith(0.5);
  });

  it('сбой сети повторяет и в итоге доходит', async () => {
    const transport = upload(new Error('network'), new Error('network'), 201);

    const result = await client(transport).uploadPhoto(TOKEN, file);

    expect(result.kind).toBe('ok');
    expect(transport).toHaveBeenCalledTimes(3);
  });

  it('ошибку сервера не повторяет: фото могло сохраниться, повтор дал бы дубль', async () => {
    const transport = upload(502, 201);

    expect(await client(transport).uploadPhoto(TOKEN, file)).toEqual({ kind: 'server-error' });
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('повторы кончаются: последний сбой сети возвращается', async () => {
    const failing = () => upload(new Error('x'), new Error('x'), new Error('x'), new Error('x'));

    expect(await client(failing(), 2).uploadPhoto(TOKEN, file)).toEqual({ kind: 'network-error' });
  });

  it.each([
    [413, 'too-large'],
    [422, 'unsupported'],
    [409, 'conflict'],
    [404, 'not-found'],
    [429, 'rate-limited'],
  ])('окончательный ответ %i не повторяется', async (status, kind) => {
    const transport = upload(status);

    expect(await client(transport).uploadPhoto(TOKEN, file)).toEqual({ kind });
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('прерванная загрузка не повторяется', async () => {
    const controller = new AbortController();
    const transport: UploadTransport = vi.fn(async () => {
      controller.abort();
      throw new Error('aborted');
    });

    const result = await client(transport).uploadPhoto(TOKEN, file, { signal: controller.signal });

    expect(result).toEqual({ kind: 'network-error' });
    expect(transport).toHaveBeenCalledTimes(1);
  });
});
