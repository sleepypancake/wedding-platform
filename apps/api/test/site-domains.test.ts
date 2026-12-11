import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  SITE_WEDDING_HEADER,
  type Domain,
  type DomainCheck,
  type Invitation,
  type InvitationLink,
  type SiteResolve,
  type Wedding,
  type Website,
  type WebsiteDomains,
} from '@wedding/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SiteNotifier } from '../src/modules/site-content/site-notifier.js';
import { DomainVerifier, type DnsLookup } from '../src/modules/site-domains/domain-verifier.js';
import { call, login, sessionCookie, startTestApp, testData } from './helpers/test-app.js';
import { TEST_SITE_REVALIDATE_SECRET } from './test-key.js';

type TestApp = Awaited<ReturnType<typeof startTestApp>>;
type Who = 'couple' | 'planner' | 'admin' | 'stranger';

// домен платформы и адрес сервера — только вымышленные (example.test, 192.0.2.0/24)
const BASE = 'sites.example.test';
const SERVER_IP = '192.0.2.10';
// внутренний адрес сервера сайтов: просьба забыть адреса уходит сюда, не на домен пары
const SITES_INTERNAL = 'http://sites-internal.example.test:3002';

let ctx: TestApp;
let verifier: DomainVerifier;
let notifier: SiteNotifier;
const data = testData(() => ctx.prisma);
const cookies = {} as Record<Who, string>;
let ours: string;
let oursSlug: string;
let theirs: string;

// подменённый DNS: адрес → записи
const dnsRecords = new Map<string, { cname?: string[]; addresses?: string[] }>();
const fakeDns: DnsLookup = {
  cname: async (hostname) => dnsRecords.get(hostname)?.cname ?? [],
  addresses: async (hostname) => dnsRecords.get(hostname)?.addresses ?? [],
};

const unique = (prefix = 'site') => `${prefix}-${randomUUID().slice(0, 8)}.example.test`;

beforeAll(async () => {
  // настройки читаются при запуске приложения; файл тестов идёт в своём процессе
  vi.stubEnv('SITES_BASE_DOMAIN', BASE);
  vi.stubEnv('SITES_PUBLIC_IPS', SERVER_IP);
  vi.stubEnv('SITES_INTERNAL_URL', SITES_INTERNAL);
  vi.stubEnv('SITE_REVALIDATE_SECRET', TEST_SITE_REVALIDATE_SECRET);
  ctx = await startTestApp();
  verifier = ctx.app.get(DomainVerifier);
  notifier = ctx.app.get(SiteNotifier);
  verifier.dns = fakeDns;

  const users = {
    couple: await data.createUser(),
    planner: await data.createUser(),
    admin: await data.createUser({ platformAdmin: true }),
    stranger: await data.createUser(),
  };
  const wedding = await data.createWedding([
    { userId: users.couple.id, role: 'COUPLE' },
    { userId: users.planner.id, role: 'PLANNER' },
  ]);
  ours = wedding.id;
  oursSlug = wedding.slug;
  theirs = (await data.createWedding([{ userId: users.stranger.id, role: 'COUPLE' }])).id;

  for (const [who, user] of Object.entries(users)) {
    cookies[who as Who] = sessionCookie(await login(ctx.url, user.email));
  }
});

beforeEach(async () => {
  dnsRecords.clear();
  vi.spyOn(notifier, 'send')
    .mockClear()
    .mockResolvedValue(new Response(null, { status: 204 }));
  for (const weddingId of [ours, theirs]) {
    await ctx.prisma.weddingWebsite.deleteMany({ where: { weddingId } });
    await ctx.prisma.household.deleteMany({ where: { weddingId } });
    await ctx.prisma.weddingSettings.upsert({
      where: { weddingId },
      create: { weddingId, languages: ['ru', 'en'] },
      update: { siteUrl: null, languages: ['ru', 'en'] },
    });
  }
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await data.cleanUp();
  await ctx.app.close();
});

const send = <T>(who: Who | null, path: string, method = 'GET', body?: unknown, wedding = ours) =>
  call<T>(ctx.url, `/weddings/${wedding}${path}`, {
    method,
    body,
    cookie: who ? cookies[who] : undefined,
  });

const createSite = (wedding = ours) =>
  send<Website>('admin', '/website', 'POST', { frontendKey: 'dolce-vita' }, wedding);
const domains = (who: Who = 'couple', wedding = ours) =>
  send<WebsiteDomains>(who, '/website/domains', 'GET', undefined, wedding);
const addDomain = (hostname: string, who: Who = 'admin', wedding = ours) =>
  send<Domain>(who, '/website/domains', 'POST', { hostname }, wedding);
const verify = (id: string, who: Who = 'admin') =>
  send<DomainCheck>(who, `/website/domains/${id}/verify`, 'POST');
const makePrimary = (id: string, who: Who = 'admin') =>
  send<Domain>(who, `/website/domains/${id}/primary`, 'POST');
const resolve = (host: string, frontendKey = 'dolce-vita') =>
  call<SiteResolve>(
    ctx.url,
    `/site/resolve?host=${encodeURIComponent(host)}&frontendKey=${frontendKey}`,
  );
const tlsAllowed = async (domain: string) =>
  (await fetch(`${ctx.url}/site/tls-allowed?domain=${encodeURIComponent(domain)}`)).status;

describe('адреса при создании сайта', () => {
  it('поддомен платформы из slug — проверен и основной', async () => {
    const site = await createSite();
    expect(site.status).toBe(201);
    const subdomain = `${oursSlug}.${BASE}`;
    expect(site.body.siteUrl).toBe(`https://${subdomain}`);

    const list = await domains('planner');
    expect(list.status).toBe(200);
    expect(list.body).toMatchObject({
      baseDomain: BASE,
      dnsTarget: { cname: BASE, addresses: [SERVER_IP] },
      domains: [{ hostname: subdomain, kind: 'SUBDOMAIN', isPrimary: true }],
    });
    expect(list.body.domains[0]!.verifiedAt).not.toBeNull();
  });

  it('прежний адрес из настроек становится основным, поле настроек очищается', async () => {
    const previous = unique('old');
    await ctx.prisma.weddingSettings.update({
      where: { weddingId: ours },
      data: { siteUrl: `https://${previous}` },
    });
    await createSite();

    const list = await domains();
    expect(
      list.body.domains.map(({ hostname, kind, isPrimary }) => [hostname, kind, isPrimary]),
    ).toEqual([
      [previous, 'CUSTOM', true],
      [`${oursSlug}.${BASE}`, 'SUBDOMAIN', false],
    ]);
    const settings = await ctx.prisma.weddingSettings.findUnique({ where: { weddingId: ours } });
    expect(settings?.siteUrl).toBeNull();
    const wedding = await send<Wedding>('couple', '');
    expect(wedding.body).toMatchObject({
      siteUrl: `https://${previous}`,
      siteFrontendKey: 'dolce-vita',
    });
  });
});

describe('свой домен', () => {
  beforeEach(async () => {
    await createSite();
  });

  it('добавляет администратор; адрес нормализуется и ждёт проверки', async () => {
    const hostname = unique();
    const added = await addDomain(`  ${hostname.toUpperCase()}. `);
    expect(added.status).toBe(201);
    expect(added.body).toMatchObject({
      hostname,
      kind: 'CUSTOM',
      isPrimary: false,
      verifiedAt: null,
      url: `https://${hostname}`,
    });
    // непроверенный адрес сайт не показывает и сертификат не выпускается
    expect((await resolve(hostname)).status).toBe(404);
    expect(await tlsAllowed(hostname)).toBe(404);
  });

  it('другой поддомен платформы проверен сразу', async () => {
    const added = await addDomain(`anna-petr-${randomUUID().slice(0, 6)}.${BASE}`);
    expect(added.body).toMatchObject({ kind: 'SUBDOMAIN', isPrimary: false });
    expect(added.body.verifiedAt).not.toBeNull();
  });

  it.each(['https://example.test', 'example.test/path', '192.0.2.1', 'localhost', 'a.localhost'])(
    'не адрес %j — 400',
    async (hostname) => {
      expect((await addDomain(hostname)).status).toBe(400);
    },
  );

  it('адрес чужой свадьбы — 409 без её названия; свой повтор — 409', async () => {
    await createSite(theirs);
    const hostname = unique();
    expect((await addDomain(hostname, 'admin', theirs)).status).toBe(201);

    const conflict = await addDomain(hostname);
    expect(conflict.status).toBe(409);
    expect(JSON.stringify(conflict.body)).toContain('Адрес уже занят');
    expect(JSON.stringify(conflict.body)).not.toContain('Test wedding');

    const mine = unique();
    await addDomain(mine);
    expect((await addDomain(mine)).status).toBe(409);
  });

  it('без права wedding.manage — 403; список видят пара и организатор', async () => {
    for (const who of ['couple', 'planner'] as const) {
      expect((await addDomain(unique(), who)).status).toBe(403);
      expect((await domains(who)).status).toBe(200);
    }
    const id = (await addDomain(unique())).body.id;
    expect((await verify(id, 'couple')).status).toBe(403);
    expect((await makePrimary(id, 'planner')).status).toBe(403);
    expect((await send('couple', `/website/domains/${id}`, 'DELETE')).status).toBe(403);
    // чужая свадьба не раскрывается
    expect((await domains('stranger')).status).toBe(404);
  });

  it('проверка DNS: нет записи, указывает не туда, CNAME и A на сервер', async () => {
    const missing = (await addDomain(unique())).body;
    expect((await verify(missing.id)).body).toMatchObject({ ok: false, problem: 'NOT_FOUND' });

    const wrong = (await addDomain(unique())).body;
    dnsRecords.set(wrong.hostname, {
      cname: ['elsewhere.example.test.'],
      addresses: ['198.51.100.7'],
    });
    expect((await verify(wrong.id)).body).toMatchObject({
      ok: false,
      problem: 'WRONG_TARGET',
      domain: { verifiedAt: null },
    });

    const viaCname = (await addDomain(unique())).body;
    dnsRecords.set(viaCname.hostname, { cname: [`${BASE}.`] });
    const cnameCheck = await verify(viaCname.id);
    expect(cnameCheck.body).toMatchObject({ ok: true, problem: null });
    expect(cnameCheck.body.domain.verifiedAt).not.toBeNull();

    const viaA = (await addDomain(unique())).body;
    dnsRecords.set(viaA.hostname, { addresses: [SERVER_IP] });
    expect((await verify(viaA.id)).body).toMatchObject({ ok: true });
    expect(await tlsAllowed(viaA.hostname)).toBe(200);
  });

  it('основным становится только проверенный адрес; ссылки приглашений — от основного', async () => {
    const hostname = unique();
    const domain = (await addDomain(hostname)).body;
    expect((await makePrimary(domain.id)).status).toBe(409);

    dnsRecords.set(hostname, { addresses: [SERVER_IP] });
    await verify(domain.id);
    const primary = await makePrimary(domain.id);
    expect(primary.status).toBe(200);
    expect(primary.body.isPrimary).toBe(true);
    // сервер сайтов забывает адреса свадьбы; секрет уходит на его внутренний адрес
    await vi.waitFor(() =>
      expect(notifier.send).toHaveBeenCalledWith(
        `${SITES_INTERNAL}/api/revalidate`,
        TEST_SITE_REVALIDATE_SECRET,
        { weddingId: ours },
      ),
    );

    const list = await domains();
    expect(list.body.domains.filter((item) => item.isPrimary).map((item) => item.hostname)).toEqual(
      [hostname],
    );

    const household = await ctx.prisma.household.create({
      data: {
        weddingId: ours,
        name: 'Семья',
        locale: 'en',
        guests: { create: [{ firstName: 'Иван' }] },
      },
    });
    const invitation = (
      await send<Invitation[]>('couple', '/invitations', 'POST', { householdId: household.id })
    ).body[0]!;
    const link = await send<InvitationLink>('couple', `/invitations/${invitation.id}/link`);
    expect(link.body.url).toMatch(
      new RegExp(`^https://${hostname.replace(/\./g, '\\.')}/en/invite#`),
    );
  });

  it('основной адрес удалить нельзя, другой — можно', async () => {
    const list = await domains();
    const primary = list.body.domains[0]!;
    expect((await send('admin', `/website/domains/${primary.id}`, 'DELETE')).status).toBe(409);

    const other = (await addDomain(unique())).body;
    expect((await send('admin', `/website/domains/${other.id}`, 'DELETE')).status).toBe(204);
    expect((await domains()).body.domains).toHaveLength(1);
  });

  it('адрес другой свадьбы через маршрут этой — 404', async () => {
    await createSite(theirs);
    const foreign = (await addDomain(unique(), 'admin', theirs)).body;
    expect((await verify(foreign.id)).status).toBe(404);
    expect((await makePrimary(foreign.id)).status).toBe(404);
  });
});

describe('сервер сайта: resolve и tls-allowed', () => {
  it('основной адрес — без перехода, другой — с переходом на основной', async () => {
    await createSite();
    const subdomain = `${oursSlug}.${BASE}`;
    const extra = (await addDomain(unique())).body;
    dnsRecords.set(extra.hostname, { cname: [BASE] });
    await verify(extra.id);

    const main = await resolve(subdomain.toUpperCase() + '.');
    expect(main.status).toBe(200);
    expect(main.body).toEqual({
      weddingId: ours,
      frontendKey: 'dolce-vita',
      primaryHost: subdomain,
      primaryUrl: `https://${subdomain}`,
      isPrimary: true,
    });

    const secondary = await resolve(extra.hostname);
    expect(secondary.body).toMatchObject({ isPrimary: false, primaryUrl: `https://${subdomain}` });
    expect(await tlsAllowed(subdomain)).toBe(200);
  });

  it('неизвестный адрес, мусор и сайт другого дизайна — 404', async () => {
    await createSite();
    expect((await resolve(unique())).status).toBe(404);
    expect((await resolve('bad host/../x')).status).toBe(404);
    expect((await resolve(`${oursSlug}.${BASE}`, 'other-design')).status).toBe(404);
    expect((await call(ctx.url, '/site/resolve')).status).toBe(404);
    expect(await tlsAllowed(unique())).toBe(404);
    expect((await fetch(`${ctx.url}/site/tls-allowed`)).status).toBe(404);
  });
});

describe('ссылка гостя на адресе чужой свадьбы', () => {
  it('токен другой свадьбы получает ответ неверной ссылки', async () => {
    await ctx.prisma.weddingSettings.update({
      where: { weddingId: ours },
      data: { siteUrl: 'https://guests.example.test' },
    });
    const household = await ctx.prisma.household.create({
      data: { weddingId: ours, name: 'Гости', guests: { create: [{ firstName: 'Ольга' }] } },
    });
    const invitation = (
      await send<Invitation[]>('couple', '/invitations', 'POST', { householdId: household.id })
    ).body[0]!;
    const link = await send<InvitationLink>('couple', `/invitations/${invitation.id}/link`);
    const token = link.body.url.split('#')[1]!;

    const view = (headers: Record<string, string>) =>
      fetch(`${ctx.url}/guest/invitation`, {
        headers: { authorization: `Bearer ${token}`, ...headers },
      });

    expect((await view({})).status).toBe(200);
    expect((await view({ [SITE_WEDDING_HEADER]: ours })).status).toBe(200);
    expect((await view({ [SITE_WEDDING_HEADER]: theirs })).status).toBe(404);
    expect((await view({ [SITE_WEDDING_HEADER]: 'not-an-id' })).status).toBe(404);

    const uploads = await fetch(`${ctx.url}/guest/uploads`, {
      headers: { authorization: `Bearer ${token}`, [SITE_WEDDING_HEADER]: theirs },
    });
    expect(uploads.status).toBe(404);
    const gallery = (siteWedding: string) =>
      fetch(`${ctx.url}/guest/gallery`, {
        headers: { authorization: `Bearer ${token}`, [SITE_WEDDING_HEADER]: siteWedding },
      });
    expect((await gallery(theirs)).status).toBe(404);
    // своя свадьба: дальше решает галерея (здесь она выключена), но не «неверная ссылка» адреса
    expect((await gallery(ours)).status).toBe(
      (
        await fetch(`${ctx.url}/guest/gallery`, {
          headers: { authorization: `Bearer ${token}` },
        })
      ).status,
    );
  });
});

describe('языки сайта', () => {
  const putLanguages = (who: Who, languages: unknown, wedding = ours) =>
    send<Wedding>(who, '/languages', 'PUT', { languages }, wedding);

  it('пара и организатор меняют языки; первый — основной', async () => {
    await createSite();
    const couple = await putLanguages('couple', ['en', 'hy']);
    expect(couple.status).toBe(200);
    expect(couple.body.languages).toEqual(['en', 'hy']);
    expect((await putLanguages('planner', ['ru'])).body.languages).toEqual(['ru']);
  });

  it('язык не из дизайна, пустой список и повтор — 400; чужая свадьба — 404', async () => {
    await createSite();
    expect((await putLanguages('couple', ['ru', 'de'])).status).toBe(400);
    expect((await putLanguages('couple', [])).status).toBe(400);
    expect((await putLanguages('couple', ['ru', 'ru'])).status).toBe(400);
    expect((await putLanguages('stranger', ['ru'])).status).toBe(404);
  });

  it('без сайта — любой язык из полного списка', async () => {
    expect((await putLanguages('couple', ['ru', 'de'])).status).toBe(200);
  });
});

describe('адрес сайта в управлении свадьбой', () => {
  it('у свадьбы без сайта меняется, с сайтом — 409', async () => {
    const before = await send<Wedding>('admin', '/management', 'PATCH', {
      siteUrl: 'https://demo.example.test',
    });
    expect(before.status).toBe(200);
    expect(before.body).toMatchObject({
      siteUrl: 'https://demo.example.test',
      siteFrontendKey: null,
    });

    await createSite();
    const after = await send('admin', '/management', 'PATCH', {
      siteUrl: 'https://x.example.test',
    });
    expect(after.status).toBe(409);
    // прочие поля управления меняются как раньше
    expect((await send('admin', '/management', 'PATCH', { status: 'ACTIVE' })).status).toBe(200);
  });

  it('языки и здесь — только языки дизайна сайта', async () => {
    await createSite();
    const patch = (languages: string[]) =>
      send<Wedding>('admin', '/management', 'PATCH', { languages });
    expect((await patch(['ru', 'de'])).status).toBe(400);
    expect((await patch(['hy'])).body.languages).toEqual(['hy']);
  });
});

describe('миграция: перенос siteUrl в адреса', () => {
  const migration = readFileSync(
    new URL('../prisma/migrations/20261211200000_site_domains/migration.sql', import.meta.url),
    'utf8',
  );
  const transfer = migration
    .slice(
      migration.indexOf('-- перенос siteUrl: начало'),
      migration.indexOf('-- перенос siteUrl: конец'),
    )
    .split(/;\s*\n/)
    .map((statement) => statement.trim())
    .filter((statement) => statement.replace(/--.*$/gm, '').trim() !== '');

  it('у свадьбы с сайтом адрес становится основным, у свадьбы без сайта остаётся', async () => {
    const withSite = unique('moved');
    const withoutSite = unique('kept');
    // сайт создаётся напрямую в базе: как у свадеб, созданных до этой версии
    await ctx.prisma.weddingWebsite.create({
      data: { weddingId: ours, frontendKey: 'dolce-vita' },
    });
    await ctx.prisma.weddingSettings.update({
      where: { weddingId: ours },
      data: { siteUrl: `https://${withSite}` },
    });
    await ctx.prisma.weddingSettings.update({
      where: { weddingId: theirs },
      data: { siteUrl: `https://${withoutSite}` },
    });

    const rollback = new Error('откат: перенос проверяется без следа в базе');
    const seen = await ctx.prisma
      .$transaction(async (tx) => {
        expect(transfer).toHaveLength(2);
        for (const statement of transfer) await tx.$executeRawUnsafe(statement);
        const result = {
          domain: await tx.domain.findUnique({ where: { hostname: withSite } }),
          ours: await tx.weddingSettings.findUnique({ where: { weddingId: ours } }),
          theirs: await tx.weddingSettings.findUnique({ where: { weddingId: theirs } }),
        };
        throw Object.assign(rollback, { result });
      })
      .catch((error: unknown) => {
        if (error !== rollback) throw error;
        return (rollback as Error & { result: Record<string, unknown> }).result;
      });

    expect(seen.domain).toMatchObject({ kind: 'CUSTOM', isPrimary: true });
    expect((seen.domain as { verifiedAt: Date | null }).verifiedAt).not.toBeNull();
    expect(seen.ours).toMatchObject({ siteUrl: null });
    expect(seen.theirs).toMatchObject({ siteUrl: `https://${withoutSite}` });
  });

  it('хост — как его ищет API: без :443; IP не переносится и остаётся в настройках', async () => {
    const host = unique('port');
    for (const weddingId of [ours, theirs]) {
      await ctx.prisma.weddingWebsite.create({ data: { weddingId, frontendKey: 'dolce-vita' } });
    }
    await ctx.prisma.weddingSettings.update({
      where: { weddingId: ours },
      data: { siteUrl: `https://${host.toUpperCase()}:443/` },
    });
    await ctx.prisma.weddingSettings.update({
      where: { weddingId: theirs },
      data: { siteUrl: 'https://192.0.2.10' },
    });

    const rollback = new Error('откат: перенос проверяется без следа в базе');
    const seen = await ctx.prisma
      .$transaction(async (tx) => {
        for (const statement of transfer) await tx.$executeRawUnsafe(statement);
        const result = {
          domain: await tx.domain.findUnique({ where: { hostname: host } }),
          ip: await tx.domain.count({ where: { hostname: { startsWith: '192.0.2.10' } } }),
          theirs: await tx.weddingSettings.findUnique({ where: { weddingId: theirs } }),
        };
        throw Object.assign(rollback, { result });
      })
      .catch((error: unknown) => {
        if (error !== rollback) throw error;
        return (rollback as Error & { result: Record<string, unknown> }).result;
      });

    expect(seen.domain).toMatchObject({ kind: 'CUSTOM', isPrimary: true });
    expect(seen.ip).toBe(0);
    expect(seen.theirs).toMatchObject({ siteUrl: 'https://192.0.2.10' });
  });
});
