import { ALBUM_ACCESS_HEADER } from '@wedding/contracts';
import { describe, expect, it, vi } from 'vitest';
import { isId, proxyGalleryRequest, proxyMedia, type GalleryRoute } from './gallery-proxy';

const TOKEN = 'T'.repeat(43);
const API = 'http://api.example.test';
const ID = '11111111-1111-4111-8111-111111111111';

const request = (init: RequestInit & { headers?: Record<string, string> } = {}) =>
  new Request('http://site.example.test/api/x', init);

const upstream = (status: number, body: unknown = null) =>
  vi.fn<typeof fetch>(() =>
    Promise.resolve(
      body === null ? new Response(null, { status }) : Response.json(body, { status }),
    ),
  );

const run = (req: Request, route: GalleryRoute, fetchApi = upstream(200, {})) =>
  proxyGalleryRequest(req, route, { fetch: fetchApi, apiUrl: API });

describe('proxyGalleryRequest', () => {
  it('открытая галерея: без токена, без заголовков авторизации, ответ без кэша', async () => {
    const fetchApi = upstream(200, { albums: [] });

    const response = await run(
      request({ headers: { authorization: `Bearer ${TOKEN}` } }),
      { path: '/public/weddings/w1/gallery', method: 'GET', token: 'none' },
      fetchApi,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ albums: [] });
    expect(response.headers.get('cache-control')).toBe('no-store');
    const [url, init] = fetchApi.mock.calls[0]!;
    expect(url).toBe(`${API}/public/weddings/w1/gallery`);
    expect(init?.headers).toEqual({});
  });

  it('обязательный токен: без правильного токена 404 и в API не ходит', async () => {
    for (const header of [undefined, 'Bearer short', `Bearer ${'T'.repeat(42)}!`]) {
      const fetchApi = upstream(200, {});
      const response = await run(
        request({ headers: header ? { authorization: header } : {} }),
        { path: '/guest/gallery', method: 'GET', token: 'required' },
        fetchApi,
      );

      expect(response.status).toBe(404);
      expect(fetchApi).not.toHaveBeenCalled();
    }
  });

  it('необязательный токен: годный передаётся, негодный отбрасывается', async () => {
    const good = upstream(200, {});
    const bad = upstream(200, {});
    const route: GalleryRoute = { path: '/p', method: 'GET', token: 'optional' };

    await run(request({ headers: { authorization: `Bearer ${TOKEN}` } }), route, good);
    await run(request({ headers: { authorization: 'Bearer junk' } }), route, bad);

    expect(good.mock.calls[0]![1]?.headers).toEqual({ authorization: `Bearer ${TOKEN}` });
    expect(bad.mock.calls[0]![1]?.headers).toEqual({});
  });

  it('отметка доступа к альбому пересылается, если она похожа на отметку', async () => {
    const fetchApi = upstream(200, {});
    const route: GalleryRoute = { path: '/p', method: 'GET', token: 'optional', albumAccess: true };

    await run(request({ headers: { [ALBUM_ACCESS_HEADER]: 'abc.DEF_-123' } }), route, fetchApi);
    await run(request({ headers: { [ALBUM_ACCESS_HEADER]: 'bad value!' } }), route, fetchApi);

    expect(fetchApi.mock.calls[0]![1]?.headers).toEqual({ [ALBUM_ACCESS_HEADER]: 'abc.DEF_-123' });
    expect(fetchApi.mock.calls[1]![1]?.headers).toEqual({});
  });

  it('пароль: тело JSON передаётся как есть, слишком большое — 400', async () => {
    const fetchApi = upstream(200, { access: 'x' });
    const route: GalleryRoute = { path: '/u', method: 'POST', token: 'none', body: 'json' };
    const body = JSON.stringify({ password: 'test-password' });

    await run(request({ method: 'POST', body }), route, fetchApi);
    const huge = await run(
      request({ method: 'POST', body: JSON.stringify({ password: 'x'.repeat(10_000) }) }),
      route,
      fetchApi,
    );

    expect(Buffer.from(fetchApi.mock.calls[0]![1]?.body as Uint8Array).toString()).toBe(body);
    expect(fetchApi.mock.calls[0]![1]?.headers).toMatchObject({
      'content-type': 'application/json',
    });
    expect(huge.status).toBe(400);
    expect(fetchApi).toHaveBeenCalledTimes(1);
  });

  it('файл уходит как есть с типом из запроса; ответ 201 возвращается', async () => {
    const fetchApi = upstream(201, { id: ID });
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);

    const response = await run(
      request({
        method: 'POST',
        headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'image/jpeg' },
        body: bytes,
      }),
      { path: '/guest/uploads', method: 'POST', token: 'required', body: 'file' },
      fetchApi,
    );

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: ID });
    const init = fetchApi.mock.calls[0]![1]!;
    expect(init.headers).toMatchObject({ 'content-type': 'image/jpeg' });
    expect([...(init.body as Uint8Array)]).toEqual([...bytes]);
  });

  it('слишком большой файл — 413 без обращения к API (по заявленному размеру и по потоку)', async () => {
    const fetchApi = upstream(201, {});
    const route: GalleryRoute = {
      path: '/guest/uploads',
      method: 'POST',
      token: 'required',
      body: 'file',
    };
    const headers = { authorization: `Bearer ${TOKEN}` };

    const declared = await run(
      request({
        method: 'POST',
        headers: { ...headers, 'content-length': String(30 * 1024 ** 2) },
        body: 'x',
      }),
      route,
      fetchApi,
    );
    const streamed = await run(
      request({ method: 'POST', headers, body: new Uint8Array(21 * 1024 ** 2) }),
      route,
      fetchApi,
    );

    expect(declared.status).toBe(413);
    expect(streamed.status).toBe(413);
    expect(fetchApi).not.toHaveBeenCalled();
  });

  it.each([409, 413, 422, 429, 404, 400])(
    'ответ API %i для загрузки проходит без тела',
    async (status) => {
      const response = await run(
        request({ method: 'POST', headers: { authorization: `Bearer ${TOKEN}` }, body: 'x' }),
        { path: '/guest/uploads', method: 'POST', token: 'required', body: 'file' },
        upstream(status, { message: 'внутренние подробности' }),
      );

      expect(response.status).toBe(status);
      expect(await response.text()).toBe('');
    },
  );

  it('удаление: 204 проходит, остальное неожиданное — 502', async () => {
    const route: GalleryRoute = {
      path: `/guest/uploads/${ID}`,
      method: 'DELETE',
      token: 'required',
    };
    const req = () => request({ method: 'DELETE', headers: { authorization: `Bearer ${TOKEN}` } });

    expect((await run(req(), route, upstream(204))).status).toBe(204);
    expect((await run(req(), route, upstream(500))).status).toBe(502);
    expect((await run(req(), route, upstream(401))).status).toBe(502);
  });

  it('сбой сети и обрыв по времени — 502', async () => {
    const failing = vi.fn<typeof fetch>(() => Promise.reject(new Error('offline')));

    const response = await run(request(), { path: '/p', method: 'GET', token: 'none' }, failing);

    expect(response.status).toBe(502);
  });
});

describe('isId', () => {
  it('принимает UUID и отбрасывает всё прочее', () => {
    expect(isId(ID)).toBe(true);
    for (const value of ['', '../etc', `${ID}/x`, 'not-an-id', `${ID}?x=1`]) {
      expect(isId(value)).toBe(false);
    }
  });
});

describe('proxyMedia', () => {
  const file = () =>
    vi.fn<typeof fetch>(() =>
      Promise.resolve(
        new Response('image-bytes', {
          status: 200,
          headers: { 'content-type': 'image/webp', 'cache-control': 'private, max-age=300' },
        }),
      ),
    );

  it('передаёт файл с подписью из адреса и безопасными заголовками', async () => {
    const fetchApi = file();

    const response = await proxyMedia(
      new Request('http://site.example.test/media/weddings/a/b/thumb?exp=1&sig=abc'),
      ['weddings', 'a', 'b', 'thumb'],
      { fetch: fetchApi, apiUrl: API },
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('image-bytes');
    expect(response.headers.get('content-type')).toBe('image/webp');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(fetchApi.mock.calls[0]![0]).toBe(`${API}/media/weddings/a/b/thumb?exp=1&sig=abc`);
  });

  it.each([[['..', 'x']], [['a', '.']], [['a/b']], [['a%2fb']], [[]], [['a b']]])(
    'подозрительный путь %j — 404 без обращения к API',
    async (segments) => {
      const fetchApi = file();

      const response = await proxyMedia(new Request('http://site.example.test/media/x'), segments, {
        fetch: fetchApi,
        apiUrl: API,
      });

      expect(response.status).toBe(404);
      expect(fetchApi).not.toHaveBeenCalled();
    },
  );

  it('404 API остаётся 404, прочее — 502', async () => {
    const run404 = await proxyMedia(new Request('http://site.example.test/media/a'), ['a'], {
      fetch: upstream(404),
      apiUrl: API,
    });
    const run500 = await proxyMedia(new Request('http://site.example.test/media/a'), ['a'], {
      fetch: upstream(500),
      apiUrl: API,
    });

    expect(run404.status).toBe(404);
    expect(run500.status).toBe(502);
  });
});
