// @vitest-environment node
import { dolceVitaSchema, resolveContent, type SiteContentResponse } from '@wedding/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FIXTURE_IDS, fixtureSections } from '@/content/fixtures';
import {
  CONTENT_REVALIDATE_SECONDS,
  CONTENT_TAG,
  forgetLastGood,
  loadPreview,
  loadPublished,
  mainLocaleOf,
  siteDataFrom,
  sitePageState,
} from './content-source';

const API = 'http://api.example.test';
const WEDDING = '11111111-1111-4111-8111-111111111111';
const KEY = `1900000000.${'k'.repeat(43)}`;

function apiResponse(locales: ('ru' | 'en' | 'hy')[] = ['ru', 'en', 'hy']): SiteContentResponse {
  const sections = fixtureSections();
  return {
    frontendKey: 'dolce-vita',
    locales,
    eventDate: '2027-06-02T12:00:00.000Z',
    timezone: 'Asia/Yerevan',
    publishedAt: '2026-12-10T10:00:00.000Z',
    content: Object.fromEntries(
      locales.map((locale) => [locale, resolveContent(dolceVitaSchema, sections, locale)]),
    ) as SiteContentResponse['content'],
  };
}

const upstream = (status: number, body: unknown = null) =>
  vi.fn<typeof fetch>(() =>
    Promise.resolve(
      body === null ? new Response(null, { status }) : Response.json(body, { status }),
    ),
  );

const failing = () => vi.fn<typeof fetch>(() => Promise.reject(new Error('ECONNREFUSED')));

const options = (fetchApi: typeof fetch) => ({ fetch: fetchApi, apiUrl: API, weddingId: WEDDING });

let errors: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  forgetLastGood();
  errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('loadPublished', () => {
  it('берёт опубликованное у API с тегом кэша и таймером обновления', async () => {
    const fetchApi = upstream(200, apiResponse());
    const loaded = await loadPublished(options(fetchApi));

    expect(loaded.status).toBe('ok');
    const [url, init] = fetchApi.mock.calls[0]!;
    expect(url).toBe(`${API}/site/${WEDDING}/content`);
    expect(init).toMatchObject({
      cache: 'force-cache',
      // свой тег у каждой свадьбы: сброс одной не трогает остальные (ADR-02 site-domains)
      next: { revalidate: CONTENT_REVALIDATE_SECONDS, tags: [`${CONTENT_TAG}:${WEDDING}`] },
    });
  });

  it('не опубликовано (404) — «скоро откроется»', async () => {
    expect(await loadPublished(options(upstream(404)))).toEqual({ status: 'soon' });
  });

  it('сбой API после удачной загрузки — показывается прошлая версия', async () => {
    await loadPublished(options(upstream(200, apiResponse())));
    for (const fetchApi of [upstream(500), upstream(503), failing()]) {
      const loaded = await loadPublished(options(fetchApi));
      expect(loaded.status).toBe('ok');
    }
    expect(errors).toHaveBeenCalled();
  });

  it('сбой API без удачной версии — «скоро откроется», образец не показывается', async () => {
    expect(await loadPublished(options(failing()))).toEqual({ status: 'soon' });
    expect(await loadPublished(options(upstream(502)))).toEqual({ status: 'soon' });
  });

  it('снятие с публикации забывает прошлую версию', async () => {
    await loadPublished(options(upstream(200, apiResponse())));
    await loadPublished(options(upstream(404)));
    expect(await loadPublished(options(failing()))).toEqual({ status: 'soon' });
  });

  it('ответ не по схеме или для другого дизайна — как сбой', async () => {
    expect(await loadPublished(options(upstream(200, { nope: true })))).toEqual({
      status: 'soon',
    });
    const other = { ...apiResponse(), frontendKey: 'other-site' };
    expect(await loadPublished(options(upstream(200, other)))).toEqual({ status: 'soon' });
  });

  it('без WEDDING_ID к API не ходит', async () => {
    const fetchApi = upstream(200, apiResponse());
    expect(await loadPublished({ fetch: fetchApi, apiUrl: API, weddingId: '' })).toEqual({
      status: 'soon',
    });
    expect(fetchApi).not.toHaveBeenCalled();
  });
});

describe('loadPreview', () => {
  it('черновик — по ключу в заголовке и без кэша', async () => {
    const fetchApi = upstream(200, apiResponse());
    const loaded = await loadPreview(KEY, options(fetchApi));

    expect(loaded.status).toBe('ok');
    const [url, init] = fetchApi.mock.calls[0]!;
    expect(url).toBe(`${API}/site/${WEDDING}/preview`);
    expect(init?.cache).toBe('no-store');
    expect(init?.headers).toMatchObject({ 'x-preview-key': KEY });
  });

  it('ключ не по форме — к API не ходит', async () => {
    const fetchApi = upstream(200, apiResponse());
    expect(await loadPreview('../../admin', options(fetchApi))).toEqual({ status: 'expired' });
    expect(fetchApi).not.toHaveBeenCalled();
  });

  it('ключ устарел (404) или API недоступен — «ссылка устарела», ключ не в логах', async () => {
    expect(await loadPreview(KEY, options(upstream(404)))).toEqual({ status: 'expired' });
    expect(await loadPreview(KEY, options(failing()))).toEqual({ status: 'expired' });
    for (const call of errors.mock.calls) expect(String(call)).not.toContain(KEY);
  });
});

describe('страница из ответа API', () => {
  it('фото — через сервер сайта; в предпросмотре — с ключом', () => {
    const palette = FIXTURE_IDS.media.palette;
    const published = siteDataFrom(apiResponse(), 'ru', 'published')!;
    expect(published.media[palette]).toEqual({
      thumb: `/content-media/${palette}/thumb`,
      display: `/content-media/${palette}/display`,
    });
    expect(published.previewKey).toBeUndefined();

    const preview = siteDataFrom(apiResponse(), 'ru', 'preview', KEY)!;
    expect(preview.mode).toBe('preview');
    expect(preview.previewKey).toBe(KEY);
    expect(preview.media[palette]!.display).toBe(
      `/content-media/${palette}/display?key=${encodeURIComponent(KEY)}`,
    );
  });

  it('языка нет в наполнении — страницы нет', () => {
    expect(siteDataFrom(apiResponse(['ru']), 'en', 'published')).toBeNull();
  });

  it('языки — из ответа, дата и часовой пояс — из свадьбы', () => {
    const data = siteDataFrom(apiResponse(['hy', 'ru']), 'ru', 'published')!;
    expect(data.locales).toEqual(['hy', 'ru']);
    expect(data.eventDate).toBe('2027-06-02T12:00:00.000Z');
    expect(data.timezone).toBe('Asia/Yerevan');
  });

  it('основной язык — из настройки сайта, если на нём есть наполнение, иначе первый', () => {
    expect(mainLocaleOf(['en', 'ru'])).toBe('ru');
    expect(mainLocaleOf(['hy', 'en'])).toBe('hy');
    expect(mainLocaleOf([])).toBeNull();
  });
});

describe('sitePageState', () => {
  it('CONTENT_SOURCE=fixtures — образец с плашкой, к API не ходит', async () => {
    vi.stubEnv('CONTENT_SOURCE', 'fixtures');
    const fetchApi = upstream(200, apiResponse());
    const state = await sitePageState('en', options(fetchApi));
    expect(state.kind).toBe('page');
    expect(state.kind === 'page' && state.data.mode).toBe('sample');
    expect(fetchApi).not.toHaveBeenCalled();
  });

  it('без настройки образца — опубликованное', async () => {
    vi.stubEnv('CONTENT_SOURCE', '');
    const state = await sitePageState('en', options(upstream(200, apiResponse())));
    expect(state.kind === 'page' && state.data.mode).toBe('published');
  });

  it('язык без наполнения — 404, а `/` берёт основной язык ответа', async () => {
    vi.stubEnv('CONTENT_SOURCE', '');
    const fetchApi = upstream(200, apiResponse(['hy']));
    expect((await sitePageState('en', options(fetchApi))).kind).toBe('missing');
    const root = await sitePageState(null, options(fetchApi));
    expect(root.kind === 'page' && root.data.locale).toBe('hy');
  });

  it('не опубликовано — «скоро откроется» на языке страницы', async () => {
    vi.stubEnv('CONTENT_SOURCE', '');
    expect(await sitePageState('hy', options(upstream(404)))).toEqual({
      kind: 'soon',
      locale: 'hy',
    });
  });
});
