// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const config = vi.hoisted(() => ({
  siteConfig: {
    locales: ['ru', 'en', 'hy'],
    mainLocale: 'ru',
    features: { rsvp: true, gallery: true },
  },
}));
vi.mock('@/site.config', () => config);

const WEDDING_ID = '33333333-3333-4333-8333-333333333333';

describe('включённые части работают как в шаблоне', () => {
  beforeEach(() => {
    vi.stubEnv('WEDDING_ID', WEDDING_ID);
    vi.stubEnv('API_URL', 'http://api.test');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('галерея: публичный список идёт в API по свадьбе сайта', async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ albums: [] }), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { GET } = await import('../app/api/gallery/public/route');

    const response = await GET(new Request('http://site.test/api/gallery/public'));

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    expect(url).toBe(`http://api.test/public/weddings/${WEDDING_ID}/gallery`);
  });

  it('RSVP: запрос без токена отклоняется сайтом, не доходя до API', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { GET } = await import('../app/api/guest/invitation/route');

    const response = await GET(new Request('http://site.test/api/guest/invitation'));

    expect(response.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('без WEDDING_ID маршруты отвечают 503 и пишут одну строку в лог', async () => {
    vi.stubEnv('WEDDING_ID', '');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { GET } = await import('../app/api/gallery/public/route');

    const response = await GET(new Request('http://site.test/api/gallery/public'));

    expect(response.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledTimes(1);
  });
});
