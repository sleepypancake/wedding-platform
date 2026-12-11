import { randomUUID } from 'node:crypto';
import {
  PREVIEW_KEY_HEADER,
  type ContentMedia,
  type PreviewKey,
  type PublishRejected,
  type SiteContentResponse,
  type Website,
  type WebsiteSection,
} from '@wedding/contracts';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PreviewKeys } from '../src/modules/site-content/preview-key.js';
import { isSafeTarget, SiteNotifier } from '../src/modules/site-content/site-notifier.js';
import { call, login, sessionCookie, startTestApp, testData } from './helpers/test-app.js';
import { jpegBytes, uploadFile } from './helpers/photos.js';
import { TEST_SITE_REVALIDATE_SECRET } from './test-key.js';

type TestApp = Awaited<ReturnType<typeof startTestApp>>;
type Who = 'couple' | 'planner' | 'admin' | 'stranger';

const SITE = 'https://site.example.test';

let ctx: TestApp;
let notifier: SiteNotifier;
const data = testData(() => ctx.prisma);
const cookies = {} as Record<Who, string>;
let ours: string;
let theirs: string;

beforeAll(async () => {
  ctx = await startTestApp();
  notifier = ctx.app.get(SiteNotifier);

  const users = {
    couple: await data.createUser(),
    planner: await data.createUser(),
    admin: await data.createUser({ platformAdmin: true }),
    stranger: await data.createUser(),
  };
  ours = (
    await data.createWedding([
      { userId: users.couple.id, role: 'COUPLE' },
      { userId: users.planner.id, role: 'PLANNER' },
    ])
  ).id;
  theirs = (await data.createWedding([{ userId: users.stranger.id, role: 'COUPLE' }])).id;

  for (const [who, user] of Object.entries(users)) {
    cookies[who as Who] = sessionCookie(await login(ctx.url, user.email));
  }
});

beforeEach(async () => {
  for (const weddingId of [ours, theirs]) {
    await ctx.prisma.weddingWebsite.deleteMany({ where: { weddingId } });
    await ctx.prisma.mediaAsset.deleteMany({ where: { weddingId } });
    await ctx.prisma.weddingSettings.upsert({
      where: { weddingId },
      create: {
        weddingId,
        siteUrl: SITE,
        languages: ['ru', 'en'],
        eventDate: new Date('2027-06-02T12:00:00Z'),
      },
      update: {
        siteUrl: SITE,
        languages: ['ru', 'en'],
        eventDate: new Date('2027-06-02T12:00:00Z'),
      },
    });
  }
  // сайт свадьбы в тестах не вызывается по сети
  vi.spyOn(notifier, 'send').mockResolvedValue(new Response(null, { status: 200 }));
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await data.cleanUp();
  await ctx.app.close();
});

const send = <T = Record<string, unknown>>(
  who: Who | null,
  path: string,
  method = 'GET',
  body?: unknown,
) => call<T>(ctx.url, path, { method, body, cookie: who ? cookies[who] : undefined });

const sitePath = (weddingId = ours) => `/weddings/${weddingId}/website`;

async function createSite(weddingId = ours) {
  const response = await send<Website>('admin', sitePath(weddingId), 'POST', {
    frontendKey: 'dolce-vita',
  });
  expect(response.status).toBe(201);
  return response.body;
}

const sectionOf = (site: Website, key: string) => site.sections.find((item) => item.key === key)!;

async function save(
  key: string,
  body: Record<string, unknown>,
  who: Who = 'couple',
  weddingId = ours,
) {
  const site = (
    await send<Website>(who === 'stranger' ? 'stranger' : 'couple', sitePath(weddingId))
  ).body;
  return send<WebsiteSection>(who, `${sitePath(weddingId)}/sections/${key}`, 'PUT', {
    version: sectionOf(site, key).version,
    content: {},
    translations: {},
    ...body,
  });
}

// Наполнение, которое проходит публикацию на ru и en
async function fillRequired(weddingId = ours, who: Who = 'couple') {
  const event = randomUUID();
  const point = randomUUID();
  const responses = [
    await save(
      'welcome',
      {
        translations: {
          ru: { nameFirst: 'Анна', nameSecond: 'Михаил' },
          en: { nameFirst: 'Anna', nameSecond: 'Mikhail' },
        },
      },
      who,
      weddingId,
    ),
    await save(
      'schedule',
      {
        content: { events: [{ id: event, time: '16:00', illustration: 'rings' }] },
        translations: {
          ru: { events: { [event]: { title: 'Церемония' } } },
          en: { events: { [event]: { title: 'Ceremony' } } },
        },
      },
      who,
      weddingId,
    ),
    await save(
      'location',
      {
        content: { points: [{ id: point, mapUrl: 'https://example.test/map' }] },
        translations: {
          ru: { points: { [point]: { name: 'Площадка' } } },
          en: { points: { [point]: { name: 'Venue' } } },
        },
      },
      who,
      weddingId,
    ),
  ];
  for (const response of responses) expect(response.status).toBe(200);
  return { event, point };
}

const publicContent = (weddingId = ours) =>
  call<SiteContentResponse>(ctx.url, `/site/${weddingId}/content`);

describe('создание сайта', () => {
  it('администратор создаёт сайт с дизайном из реестра: страница и пустые разделы', async () => {
    const site = await createSite();

    expect(site).toMatchObject({
      frontendKey: 'dolce-vita',
      status: 'DRAFT',
      languages: ['ru', 'en'],
      siteUrl: SITE,
      lastPublishedAt: null,
      publicationCount: 0,
      hasUnpublishedChanges: false,
    });
    expect(site.sections.map((section) => section.key)).toEqual([
      'welcome',
      'schedule',
      'location',
      'dressCode',
      'wishes',
      'meta',
    ]);
    expect(
      await ctx.prisma.websiteSection.count({ where: { page: { website: { weddingId: ours } } } }),
    ).toBe(6);
  });

  it('пара и организатор сайт не создают; второй сайт и неизвестный дизайн — отказ', async () => {
    for (const who of ['couple', 'planner'] as const) {
      expect((await send(who, sitePath(), 'POST', { frontendKey: 'dolce-vita' })).status).toBe(403);
    }
    expect((await send('admin', sitePath(), 'POST', { frontendKey: 'constructor' })).status).toBe(
      400,
    );
    await createSite();
    expect((await send('admin', sitePath(), 'POST', { frontendKey: 'dolce-vita' })).status).toBe(
      409,
    );
  });

  it('пока сайта нет — 404; чужой свадьбе — 404 без подробностей', async () => {
    expect((await send('couple', sitePath())).status).toBe(404);
    await createSite();
    expect((await send('stranger', sitePath())).status).toBe(404);
    expect((await send(null, sitePath())).status).toBe(401);
  });
});

describe('черновик', () => {
  beforeEach(async () => {
    await createSite();
  });

  it('пара и организатор сохраняют раздел; версия растёт, тексты лежат по языкам', async () => {
    const first = await save('welcome', { translations: { ru: { nameFirst: 'Анна' } } });
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ key: 'welcome', version: 1 });

    const second = await save(
      'welcome',
      { translations: { ru: { nameFirst: 'Анна', nameSecond: 'Михаил' } } },
      'planner',
    );
    expect(second.body.version).toBe(2);
    expect(second.body.translations).toEqual({ ru: { nameFirst: 'Анна', nameSecond: 'Михаил' } });

    const site = (await send<Website>('couple', sitePath())).body;
    expect(site.hasUnpublishedChanges).toBe(true);
  });

  it('устаревшая версия — 409 и ничего не перезаписывается', async () => {
    await save('welcome', { translations: { ru: { nameFirst: 'Анна' } } });
    const stale = await send(`couple`, `${sitePath()}/sections/welcome`, 'PUT', {
      version: 0,
      content: {},
      translations: { ru: { nameFirst: 'Мария' } },
    });

    expect(stale.status).toBe(409);
    const site = (await send<Website>('couple', sitePath())).body;
    expect(sectionOf(site, 'welcome').translations).toEqual({ ru: { nameFirst: 'Анна' } });
  });

  it('не по схеме — 400: лишнее поле, чужой язык, лимит, http-ссылка, перевод несуществующего блока', async () => {
    const bad = [
      { content: { colour: 'red' } },
      { translations: { de: { nameFirst: 'Anna' } } },
      { translations: { ru: { nameFirst: 'а'.repeat(41) } } },
    ];
    for (const body of bad) expect((await save('welcome', body)).status).toBe(400);
    expect(
      (
        await save('location', {
          content: { points: [{ id: randomUUID(), mapUrl: 'http://example.test' }] },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await save('schedule', {
          content: { events: [] },
          translations: { ru: { events: { [randomUUID()]: { title: 'X' } } } },
        })
      ).status,
    ).toBe(400);
    const unknown = await send('couple', `${sitePath()}/sections/unknown`, 'PUT', {
      version: 0,
      content: {},
      translations: {},
    });
    expect(unknown.status).toBe(404);
  });

  it('блоки: перестановка — одна правка, переводы остаются при своих блоках', async () => {
    const [a, b] = [randomUUID(), randomUUID()];
    const texts = { ru: { events: { [a]: { title: 'А' }, [b]: { title: 'Б' } } } };
    await save('schedule', { content: { events: [{ id: a }, { id: b }] }, translations: texts });
    const swapped = await save('schedule', {
      content: { events: [{ id: b }, { id: a }] },
      translations: texts,
    });

    expect(swapped.status).toBe(200);
    expect((swapped.body.content.events as { id: string }[]).map((item) => item.id)).toEqual([
      b,
      a,
    ]);
    expect(swapped.body.translations).toEqual(texts);
  });

  it('у чужой свадьбы раздел не сохранить', async () => {
    await createSite(theirs);
    const response = await send('couple', `${sitePath(theirs)}/sections/welcome`, 'PUT', {
      version: 0,
      content: {},
      translations: {},
    });
    expect(response.status).toBe(404);
  });
});

describe('публикация', () => {
  beforeEach(async () => {
    await createSite();
  });

  it('незаполненное — 422 со списком «раздел · блок · поле · язык», снимок не создаётся', async () => {
    await save('welcome', { translations: { ru: { nameFirst: 'Анна', nameSecond: 'Михаил' } } });
    const response = await send<PublishRejected>('couple', `${sitePath()}/publish`, 'POST');

    expect(response.status).toBe(422);
    expect(response.body.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ section: 'welcome', field: 'nameFirst', locale: 'en' }),
        expect.objectContaining({ section: 'schedule', fieldLabel: 'События: нужно хотя бы 1' }),
      ]),
    );
    expect(
      response.body.issues.some((issue) => issue.locale === 'ru' && issue.section === 'welcome'),
    ).toBe(false);
    expect(
      await ctx.prisma.websitePublication.count({ where: { website: { weddingId: ours } } }),
    ).toBe(0);
  });

  it('блок без перевода на одном из языков не публикуется', async () => {
    const { event } = await fillRequired();
    const extra = randomUUID();
    await save('schedule', {
      content: {
        events: [
          { id: event, time: '16:00' },
          { id: extra, time: '18:00' },
        ],
      },
      translations: {
        ru: { events: { [event]: { title: 'Церемония' }, [extra]: { title: 'Ужин' } } },
        en: { events: { [event]: { title: 'Ceremony' } } },
      },
    });

    const response = await send<PublishRejected>('couple', `${sitePath()}/publish`, 'POST');
    expect(response.status).toBe(422);
    expect(response.body.issues).toEqual([
      expect.objectContaining({
        section: 'schedule',
        item: 2,
        itemId: extra,
        field: 'title',
        locale: 'en',
      }),
    ]);
  });

  it('язык свадьбы, которого нет у дизайна, — 422', async () => {
    await fillRequired();
    await ctx.prisma.weddingSettings.update({
      where: { weddingId: ours },
      data: { languages: ['ru', 'de'] },
    });
    const response = await send<PublishRejected>('couple', `${sitePath()}/publish`, 'POST');
    expect(response.status).toBe(422);
    expect(response.body.message).toContain('de');
  });

  it('организатор публикует; сайт видит снимок, правка черновика его не меняет', async () => {
    await fillRequired();
    const published = await send<Website>('planner', `${sitePath()}/publish`, 'POST');

    expect(published.status).toBe(200);
    expect(published.body).toMatchObject({
      status: 'PUBLISHED',
      publicationCount: 1,
      hasUnpublishedChanges: false,
    });
    expect(published.body.lastPublishedAt).not.toBeNull();

    await save('welcome', {
      translations: {
        ru: { nameFirst: 'Мария', nameSecond: 'Михаил' },
        en: { nameFirst: 'Maria', nameSecond: 'Mikhail' },
      },
    });
    expect((await send<Website>('couple', sitePath())).body.hasUnpublishedChanges).toBe(true);

    const view = await publicContent();
    expect(view.status).toBe(200);
    expect(view.body).toMatchObject({
      frontendKey: 'dolce-vita',
      locales: ['ru', 'en'],
      eventDate: '2027-06-02T12:00:00.000Z',
      timezone: 'Asia/Yerevan',
    });
    expect(view.body.content.ru!.welcome).toMatchObject({ nameFirst: 'Анна' });
    expect(view.body.content.en!.schedule!.events).toEqual([
      expect.objectContaining({
        time: '16:00',
        title: 'Ceremony',
        illustration: 'rings',
        text: '',
      }),
    ]);
    // нет в снимке — нет на сайте; гостю не уходят внутренние поля
    expect(JSON.stringify(view.body)).not.toMatch(/version|publishedById|translations/);
  });

  it('номер снимка растёт; после публикации сайт просят обновиться', async () => {
    await fillRequired();
    await send('couple', `${sitePath()}/publish`, 'POST');
    const second = await send<Website>('couple', `${sitePath()}/publish`, 'POST');

    expect(second.body.publicationCount).toBe(2);
    await vi.waitFor(() =>
      expect(notifier.send).toHaveBeenCalledWith(
        `${SITE}/api/revalidate`,
        TEST_SITE_REVALIDATE_SECRET,
        { weddingId: ours },
      ),
    );
  });

  it('секрет сброса уходит только на https или на свою машину', async () => {
    expect(isSafeTarget('https://site.example.test')).toBe(true);
    expect(isSafeTarget('http://localhost:3103')).toBe(true);
    expect(isSafeTarget('http://127.0.0.1:3103')).toBe(true);
    expect(isSafeTarget('http://site.example.test')).toBe(false);
    expect(isSafeTarget('http://localhost.example.test')).toBe(false);
    expect(await notifier.notify('http://site.example.test', ours)).toBe(false);
    expect(notifier.send).not.toHaveBeenCalled();
  });

  it('сбой сайта при просьбе обновиться не отменяет публикацию', async () => {
    vi.mocked(notifier.send).mockRejectedValue(new Error('сайт недоступен'));
    await fillRequired();
    const response = await send<Website>('couple', `${sitePath()}/publish`, 'POST');
    expect(response.status).toBe(200);
    expect((await publicContent()).status).toBe(200);
  });

  it('снятие с публикации: сайт получает 404, снимки остаются', async () => {
    await fillRequired();
    await send('couple', `${sitePath()}/publish`, 'POST');
    const response = await send<Website>('planner', `${sitePath()}/unpublish`, 'POST');

    expect(response.body.status).toBe('UNPUBLISHED');
    expect((await publicContent()).status).toBe(404);
    expect(
      await ctx.prisma.websitePublication.count({ where: { website: { weddingId: ours } } }),
    ).toBe(1);
  });

  it('без входа не опубликовать; чужой — 404', async () => {
    await fillRequired();
    expect((await send(null, `${sitePath()}/publish`, 'POST')).status).toBe(401);
    expect((await send('stranger', `${sitePath()}/publish`, 'POST')).status).toBe(404);
  });
});

describe('маршруты сайта', () => {
  beforeEach(async () => {
    await createSite();
  });

  it('без публикации и у несуществующей свадьбы — 404', async () => {
    await fillRequired();
    expect((await publicContent()).status).toBe(404);
    expect((await publicContent(randomUUID())).status).toBe(404);
    expect((await call(ctx.url, '/site/not-a-uuid/content')).status).toBe(404);
  });

  it('предпросмотр: черновик по ключу; ключ чужой свадьбы, испорченный или истёкший — 404', async () => {
    await save('welcome', { translations: { ru: { nameFirst: 'Анна' } } });
    const issued = await send<PreviewKey>('planner', `${sitePath()}/preview-key`, 'POST');
    expect(issued.status).toBe(200);
    expect(issued.body.url).toBe(`${SITE}/preview?key=${encodeURIComponent(issued.body.key)}`);

    const preview = (key: string, weddingId = ours) =>
      fetch(`${ctx.url}/site/${weddingId}/preview`, { headers: { [PREVIEW_KEY_HEADER]: key } });

    const ok = await preview(issued.body.key);
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as SiteContentResponse;
    expect(body.publishedAt).toBeNull();
    expect(body.content.ru!.welcome).toMatchObject({ nameFirst: 'Анна', nameSecond: '' });

    await createSite(theirs);
    expect((await preview(issued.body.key, theirs)).status).toBe(404);
    expect((await preview(`${issued.body.key}x`)).status).toBe(404);
    const expired = ctx.app.get(PreviewKeys).issue(ours, new Date(Date.now() - 16 * 60 * 1000));
    expect((await preview(expired.key)).status).toBe(404);
    expect((await fetch(`${ctx.url}/site/${ours}/preview`)).status).toBe(404);
  });
});

describe('фото наполнения', () => {
  beforeEach(async () => {
    await createSite();
  });

  const uploadMedia = async (who: Who = 'couple') =>
    uploadFile<ContentMedia>(ctx.url, `${sitePath()}/media`, await jpegBytes(), {
      cookie: cookies[who],
    });

  const siteMedia = (assetId: string, variant = 'display', key?: string) =>
    fetch(`${ctx.url}/site/${ours}/media/${assetId}/${variant}`, {
      headers: key ? { [PREVIEW_KEY_HEADER]: key } : {},
    });

  it('загружается как фото галереи: WebP-варианты, запись файла свадьбы, без фото галереи', async () => {
    const response = await uploadMedia('planner');

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ width: 600, height: 400 });
    const asset = await ctx.prisma.mediaAsset.findUniqueOrThrow({
      where: { id: response.body.id },
      include: { photos: true },
    });
    expect(asset.weddingId).toBe(ours);
    expect(asset.photos).toEqual([]);

    const thumb = await fetch(`${ctx.url}${sitePath()}/media/${response.body.id}/thumb`, {
      headers: { cookie: cookies.couple },
    });
    expect(thumb.status).toBe(200);
    expect(thumb.headers.get('content-type')).toBe('image/webp');
    expect(
      (
        await fetch(`${ctx.url}${sitePath()}/media/${response.body.id}/original`, {
          headers: { cookie: cookies.couple },
        })
      ).status,
    ).toBe(404);
  });

  it('не фото — 422; чужой свадьбе — 404', async () => {
    const text = await uploadFile(ctx.url, `${sitePath()}/media`, Buffer.from('hello'), {
      cookie: cookies.couple,
    });
    expect(text.status).toBe(422);
    const stranger = await uploadMedia('stranger');
    expect(stranger.status).toBe(404);
  });

  it('сайт отдаёт фото только из снимка; черновик — только по ключу; оригинал — никогда', async () => {
    const inSnapshot = (await uploadMedia()).body.id;
    const draftOnly = (await uploadMedia()).body.id;
    await fillRequired();
    await save('dressCode', { content: { palette: inSnapshot } });
    await send('couple', `${sitePath()}/publish`, 'POST');
    await save('dressCode', { content: { palette: inSnapshot, forHer: [draftOnly] } });

    const published = await siteMedia(inSnapshot);
    expect(published.status).toBe(200);
    expect(published.headers.get('cache-control')).toBe('public, max-age=86400');
    expect((await siteMedia(draftOnly)).status).toBe(404);
    expect((await siteMedia(inSnapshot, 'original')).status).toBe(404);
    expect((await siteMedia(randomUUID())).status).toBe(404);

    const { key } = (await send<PreviewKey>('couple', `${sitePath()}/preview-key`, 'POST')).body;
    const preview = await siteMedia(draftOnly, 'thumb', key);
    expect(preview.status).toBe(200);
    expect(preview.headers.get('cache-control')).toBe('private, no-store');
    expect((await siteMedia(draftOnly, 'thumb', 'bad')).status).toBe(404);
  });

  it('в раздел попадает только фото сайта этой свадьбы: чужое и несуществующее — 400', async () => {
    const foreign = await ctx.prisma.mediaAsset.create({
      data: {
        weddingId: theirs,
        storageKey: `weddings/${theirs}/media/test`,
        mimeType: 'image/jpeg',
        sizeBytes: 1n,
        width: 10,
        height: 10,
      },
    });
    for (const id of [foreign.id, randomUUID()]) {
      const response = await save('dressCode', { content: { palette: id } });
      expect(response.status).toBe(400);
    }
    const own = (await uploadMedia()).body.id;
    expect((await save('dressCode', { content: { palette: own } })).status).toBe(200);
  });

  it('после снятия с публикации фото снимка сайту не отдаются', async () => {
    const id = (await uploadMedia()).body.id;
    await fillRequired();
    await save('dressCode', { content: { palette: id } });
    await send('couple', `${sitePath()}/publish`, 'POST');
    await send('couple', `${sitePath()}/unpublish`, 'POST');
    expect((await siteMedia(id)).status).toBe(404);
  });
});
