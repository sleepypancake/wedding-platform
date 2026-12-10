// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { proxyContentMedia } from './content-media';

const API = 'http://api.example.test';
const WEDDING = '11111111-1111-4111-8111-111111111111';
const ASSET = '22222222-2222-4222-8222-222222222222';
const KEY = `1900000000.${'k'.repeat(43)}`;

const request = (query = '') =>
  new Request(`http://site.example.test/content-media/${ASSET}/display${query}`);

const upstream = (status: number) =>
  vi.fn<typeof fetch>(() =>
    Promise.resolve(new Response(status === 200 ? new Uint8Array([1, 2, 3]) : null, { status })),
  );

const run = (req: Request, fetchApi: typeof fetch, assetId = ASSET, variant = 'display') =>
  proxyContentMedia(req, assetId, variant, { fetch: fetchApi, apiUrl: API, weddingId: WEDDING });

describe('proxyContentMedia', () => {
  it('опубликованное фото — из API свадьбы сайта, с долгим кэшем', async () => {
    const fetchApi = upstream(200);
    const response = await run(request(), fetchApi);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/webp');
    expect(response.headers.get('cache-control')).toBe('public, max-age=86400');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    const [url, init] = fetchApi.mock.calls[0]!;
    expect(url).toBe(`${API}/site/${WEDDING}/media/${ASSET}/display`);
    expect(init?.headers).toEqual({});
  });

  it('с ключом предпросмотра — черновик, ключ в заголовке, без кэша', async () => {
    const fetchApi = upstream(200);
    const response = await run(request(`?key=${encodeURIComponent(KEY)}`), fetchApi);

    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(fetchApi.mock.calls[0]![1]?.headers).toEqual({ 'x-preview-key': KEY });
  });

  it.each([
    ['не id', 'not-an-id', 'display'],
    ['неизвестный вариант', ASSET, 'original'],
  ])('%s — 404 без обращения к API', async (_name, assetId, variant) => {
    const fetchApi = upstream(200);
    expect((await run(request(), fetchApi, assetId, variant)).status).toBe(404);
    expect(fetchApi).not.toHaveBeenCalled();
  });

  it('ключ не по форме — 404 без обращения к API', async () => {
    const fetchApi = upstream(200);
    expect((await run(request('?key=abc'), fetchApi)).status).toBe(404);
    expect(fetchApi).not.toHaveBeenCalled();
  });

  it('нет у API — 404, сбой API — 502', async () => {
    expect((await run(request(), upstream(404))).status).toBe(404);
    expect((await run(request(), upstream(500))).status).toBe(502);
    expect(
      (
        await run(
          request(),
          vi.fn<typeof fetch>(() => Promise.reject(new Error('x'))),
        )
      ).status,
    ).toBe(502);
  });

  it('без WEDDING_ID — 404', async () => {
    const fetchApi = upstream(200);
    const response = await proxyContentMedia(request(), ASSET, 'display', {
      fetch: fetchApi,
      apiUrl: API,
      weddingId: '',
    });
    expect(response.status).toBe(404);
    expect(fetchApi).not.toHaveBeenCalled();
  });
});
