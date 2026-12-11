// @vitest-environment node
import type { SiteContentResponse, SiteResolve } from '@wedding/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetLastGood, loadPublished } from './content-source';
import { acceptedLanguages, localeFromHeader } from './accept-language';
import { proxyGalleryRequest } from './gallery-proxy';
import { proxyGuestRequest } from './guest-proxy';
import {
  CACHE_LIMIT,
  forgetResolved,
  forgetWedding,
  KNOWN_TTL_MS,
  requestHost,
  resolveHost,
  routeSiteRequest,
  UNKNOWN_TTL_MS,
  weddingIdFrom,
  WEDDING_HEADER,
} from './wedding-host';

const API = 'http://api.example.test';
const ANNA = '5a1e0000-0000-4000-8000-00000000000a';
const OLGA = '5a1e0000-0000-4000-8000-00000000000b';
const TOKEN = 'a'.repeat(43);

const site = (weddingId: string, host: string, isPrimary = true): SiteResolve => ({
  weddingId,
  frontendKey: 'dolce-vita',
  primaryHost: isPrimary ? host : 'anna.example.test',
  primaryUrl: `https://${isPrimary ? host : 'anna.example.test'}`,
  isPrimary,
});

// подменённый API: адрес → ответ resolve
function api(sites: Record<string, SiteResolve>) {
  return vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input));
    const found = sites[url.searchParams.get('host') ?? ''];
    return found ? Response.json(found) : new Response(null, { status: 404 });
  });
}

const headersOf = (values: Record<string, string>) => new Headers(values);
const route = (host: string, fetchApi: typeof fetch, path = '/', extra = {}) =>
  routeSiteRequest(new URL(`http://${host}${path}`), headersOf({ host }), {
    fetch: fetchApi,
    apiUrl: API,
    fixedWedding: null,
    sample: false,
    trustProxy: false,
    ...extra,
  });

let errors: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  forgetResolved();
  forgetLastGood();
  errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('адрес запроса', () => {
  it('Host; X-Forwarded-Host — только при TRUST_PROXY', () => {
    const headers = headersOf({
      host: 'Proxy.Internal:3000',
      'x-forwarded-host': 'anna.example.test, other.example.test',
    });
    expect(requestHost(headers, false)).toBe('proxy.internal:3000');
    expect(requestHost(headers, true)).toBe('anna.example.test');
    expect(requestHost(headersOf({ host: 'anna.example.test' }), true)).toBe('anna.example.test');
    expect(requestHost(headersOf({}), false)).toBeNull();
  });

  it('TRUST_PROXY читается из окружения', () => {
    const headers = headersOf({ host: 'a.example.test', 'x-forwarded-host': 'b.example.test' });
    vi.stubEnv('TRUST_PROXY', 'true');
    expect(requestHost(headers)).toBe('b.example.test');
    vi.stubEnv('TRUST_PROXY', '');
    expect(requestHost(headers)).toBe('a.example.test');
  });
});

describe('resolveHost: кэш ответа API', () => {
  it('найденный адрес помнится 5 минут, неизвестный — минуту', async () => {
    const fetchApi = api({ 'anna.example.test': site(ANNA, 'anna.example.test') });
    let now = 1_000;
    const options = { fetch: fetchApi, apiUrl: API, now: () => now };

    expect((await resolveHost('anna.example.test', options)).status).toBe('found');
    expect((await resolveHost('nobody.example.test', options)).status).toBe('unknown');
    const [url] = fetchApi.mock.calls[0]!;
    expect(String(url)).toBe(`${API}/site/resolve?host=anna.example.test&frontendKey=dolce-vita`);

    now += UNKNOWN_TTL_MS - 1;
    await resolveHost('anna.example.test', options);
    await resolveHost('nobody.example.test', options);
    expect(fetchApi).toHaveBeenCalledTimes(2);

    now += 2;
    await resolveHost('nobody.example.test', options);
    expect(fetchApi).toHaveBeenCalledTimes(3);
    now += KNOWN_TTL_MS;
    await resolveHost('anna.example.test', options);
    expect(fetchApi).toHaveBeenCalledTimes(4);
  });

  it('сбой API: устаревшая запись лучше ошибки; без записи — unavailable', async () => {
    let now = 0;
    const ok = api({ 'anna.example.test': site(ANNA, 'anna.example.test') });
    await resolveHost('anna.example.test', { fetch: ok, apiUrl: API, now: () => now });

    now += KNOWN_TTL_MS + 1;
    const down = vi.fn<typeof fetch>(() => Promise.reject(new Error('ECONNREFUSED')));
    const stale = await resolveHost('anna.example.test', {
      fetch: down,
      apiUrl: API,
      now: () => now,
    });
    expect(stale).toMatchObject({ status: 'found', site: { weddingId: ANNA } });
    expect(await resolveHost('olga.example.test', { fetch: down, apiUrl: API })).toEqual({
      status: 'unavailable',
    });
    expect(errors).toHaveBeenCalled();
  });

  it('ответ не по схеме или чужой дизайн — не свадьба', async () => {
    const fetchApi = vi.fn<typeof fetch>(async () =>
      Response.json({ ...site(ANNA, 'anna.example.test'), frontendKey: 'other' }),
    );
    expect(await resolveHost('anna.example.test', { fetch: fetchApi, apiUrl: API })).toEqual({
      status: 'unavailable',
    });
  });

  it('кэш ограничен: выдуманные адреса не копятся без конца', async () => {
    const fetchApi = api({});
    for (let i = 0; i <= CACHE_LIMIT; i++) {
      await resolveHost(`x${i}.example.test`, { fetch: fetchApi, apiUrl: API });
    }
    // самый старый вытеснен и спрашивается заново
    await resolveHost('x0.example.test', { fetch: fetchApi, apiUrl: API });
    expect(fetchApi).toHaveBeenCalledTimes(CACHE_LIMIT + 2);
  });

  it('поток выдуманных адресов не вытесняет найденные', async () => {
    const fetchApi = api({ 'anna.example.test': site(ANNA, 'anna.example.test') });
    await resolveHost('anna.example.test', { fetch: fetchApi, apiUrl: API });
    for (let i = 0; i <= CACHE_LIMIT; i++) {
      await resolveHost(`x${i}.example.test`, { fetch: fetchApi, apiUrl: API });
    }
    fetchApi.mockClear();
    await resolveHost('anna.example.test', { fetch: fetchApi, apiUrl: API });
    expect(fetchApi).not.toHaveBeenCalled();
  });

  it('сброс свадьбы забывает только её адреса', async () => {
    const fetchApi = api({
      'anna.example.test': site(ANNA, 'anna.example.test'),
      'olga.example.test': site(OLGA, 'olga.example.test'),
    });
    const ask = (host: string) => resolveHost(host, { fetch: fetchApi, apiUrl: API });
    await ask('anna.example.test');
    await ask('olga.example.test');
    forgetWedding(ANNA.toUpperCase());
    fetchApi.mockClear();
    await ask('anna.example.test');
    await ask('olga.example.test');
    expect(fetchApi).toHaveBeenCalledTimes(1);
  });
});

describe('routeSiteRequest', () => {
  const sites = {
    'anna.example.test': site(ANNA, 'anna.example.test'),
    'anna-old.example.test': site(ANNA, 'anna-old.example.test', false),
    'olga.example.test': site(OLGA, 'olga.example.test'),
  };

  it('два адреса двух свадеб на одном сервере — у каждого своя свадьба', async () => {
    const fetchApi = api(sites);
    expect(await route('anna.example.test', fetchApi)).toEqual({ kind: 'show', weddingId: ANNA });
    expect(await route('olga.example.test', fetchApi)).toEqual({ kind: 'show', weddingId: OLGA });
  });

  it('неосновной адрес — переход на основной с тем же путём и параметрами', async () => {
    expect(await route('anna-old.example.test', api(sites), '/en/invite?x=1')).toEqual({
      kind: 'redirect',
      location: 'https://anna.example.test/en/invite?x=1',
    });
  });

  it('основной адрес сменился, а кэш помнит старый — без петли переходов', async () => {
    const before = {
      'anna.example.test': site(ANNA, 'anna.example.test'),
      'anna-new.example.test': {
        ...site(ANNA, 'anna-new.example.test', false),
        primaryHost: 'anna.example.test',
        primaryUrl: 'https://anna.example.test',
      },
    };
    const after = {
      'anna-new.example.test': site(ANNA, 'anna-new.example.test'),
      'anna.example.test': {
        ...site(ANNA, 'anna.example.test', false),
        primaryHost: 'anna-new.example.test',
        primaryUrl: 'https://anna-new.example.test',
      },
    };
    const now = vi.fn(() => 0);
    await route('anna.example.test', api(before), '/', { now });
    now.mockReturnValue(10);
    await route('anna-new.example.test', api(before), '/', { now });
    // основной адрес сменился; запись старого основного устарела, а запись нового ещё
    // действует и ведёт на старый — обе спрашиваются заново
    now.mockReturnValue(KNOWN_TTL_MS + 1);
    expect(await route('anna.example.test', api(after), '/x', { now })).toEqual({
      kind: 'redirect',
      location: 'https://anna-new.example.test/x',
    });
    expect(await route('anna-new.example.test', api(after), '/x', { now })).toEqual({
      kind: 'show',
      weddingId: ANNA,
    });
  });

  it('неизвестный адрес — «Сайт не найден»; API недоступен — 503', async () => {
    expect(await route('nobody.example.test', api(sites))).toEqual({ kind: 'not-found' });
    const down = vi.fn<typeof fetch>(() => Promise.reject(new Error('ECONNREFUSED')));
    expect(await route('olga.example.test', down)).toEqual({ kind: 'unavailable' });
  });

  it('подделанный X-Forwarded-Host без TRUST_PROXY не выбирает свадьбу', async () => {
    const fetchApi = api(sites);
    const result = await routeSiteRequest(
      new URL('http://nobody.example.test/'),
      headersOf({ host: 'nobody.example.test', 'x-forwarded-host': 'anna.example.test' }),
      { fetch: fetchApi, apiUrl: API, fixedWedding: null, sample: false, trustProxy: false },
    );
    expect(result).toEqual({ kind: 'not-found' });
  });

  it('WEDDING_ID или образец текстов — без вопросов к API', async () => {
    const fetchApi = api(sites);
    expect(await route('nobody.example.test', fetchApi, '/', { fixedWedding: ANNA })).toEqual({
      kind: 'show',
      weddingId: null,
    });
    expect(await route('nobody.example.test', fetchApi, '/', { sample: true })).toEqual({
      kind: 'show',
      weddingId: null,
    });
    expect(fetchApi).not.toHaveBeenCalled();
  });
});

describe('свадьба запроса для страниц и маршрутов', () => {
  it('WEDDING_ID важнее заголовка; без него — заголовок от proxy.ts', () => {
    const headers = headersOf({ [WEDDING_HEADER]: OLGA.toUpperCase() });
    vi.stubEnv('WEDDING_ID', ANNA);
    expect(weddingIdFrom(headers)).toBe(ANNA);
    vi.stubEnv('WEDDING_ID', '');
    expect(weddingIdFrom(headers)).toBe(OLGA);
    expect(weddingIdFrom(headersOf({ [WEDDING_HEADER]: 'nope' }))).toBeNull();
    expect(weddingIdFrom(headersOf({}))).toBeNull();
  });

  it('прокси гостя передаёт API свадьбу адреса вместе с токеном', async () => {
    vi.stubEnv('WEDDING_ID', '');
    const fetchApi = vi.fn<typeof fetch>(async () => Response.json({}));
    const request = new Request('http://anna.example.test/api/guest/invitation', {
      headers: { authorization: `Bearer ${TOKEN}`, [WEDDING_HEADER]: ANNA },
    });
    await proxyGuestRequest(request, '/guest/invitation', { fetch: fetchApi, apiUrl: API });
    expect(fetchApi.mock.calls[0]![1]!.headers).toMatchObject({ [WEDDING_HEADER]: ANNA });

    await proxyGalleryRequest(
      request,
      { path: '/guest/uploads', method: 'GET', token: 'required' },
      { fetch: fetchApi, apiUrl: API },
    );
    expect(fetchApi.mock.calls[1]![1]!.headers).toMatchObject({ [WEDDING_HEADER]: ANNA });
  });

  it('последняя удачная версия хранится по свадьбе и не смешивается', async () => {
    const response = (title: string): SiteContentResponse => ({
      frontendKey: 'dolce-vita',
      locales: ['ru'],
      eventDate: null,
      timezone: 'Asia/Yerevan',
      publishedAt: null,
      content: { ru: { welcome: { title } } },
    });
    const ok = (body: SiteContentResponse) => vi.fn<typeof fetch>(async () => Response.json(body));
    await loadPublished({ fetch: ok(response('Анна')), apiUrl: API, weddingId: ANNA });
    await loadPublished({ fetch: ok(response('Ольга')), apiUrl: API, weddingId: OLGA });

    const down = vi.fn<typeof fetch>(() => Promise.reject(new Error('ECONNREFUSED')));
    const anna = await loadPublished({ fetch: down, apiUrl: API, weddingId: ANNA });
    const olga = await loadPublished({ fetch: down, apiUrl: API, weddingId: OLGA });
    expect(anna).toMatchObject({
      status: 'ok',
      response: { content: { ru: { welcome: { title: 'Анна' } } } },
    });
    expect(olga).toMatchObject({
      status: 'ok',
      response: { content: { ru: { welcome: { title: 'Ольга' } } } },
    });
  });
});

describe('язык страницы «Сайт не найден»', () => {
  it('язык браузера из Accept-Language, иначе основной', () => {
    expect(acceptedLanguages('en-GB,en;q=0.9,ru;q=0.8')).toEqual(['en-GB', 'en', 'ru']);
    expect(localeFromHeader('de-DE,en;q=0.5')).toBe('en');
    expect(localeFromHeader('hy')).toBe('hy');
    expect(localeFromHeader(null)).toBe('ru');
    expect(localeFromHeader('<script>')).toBe('ru');
  });
});
