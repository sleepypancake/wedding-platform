import { randomUUID } from 'node:crypto';
import { Controller, Get, Param, Post } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PlatformAdminOnly } from '../src/modules/access/platform-admin.decorator.js';
import { RequirePermission } from '../src/modules/access/require-permission.decorator.js';
import { Public } from '../src/modules/auth/public.decorator.js';
import { login, sessionCookie, startTestApp, testData } from './helpers/test-app.js';

@Controller('weddings/:weddingId')
class ProbeWeddingController {
  @Get('guests')
  @RequirePermission('guests.view')
  guests(@Param('weddingId') weddingId: string) {
    return { weddingId };
  }

  // право, которого у организатора нет (site.publish у него есть с плана site-content)
  @Post('publish')
  @RequirePermission('members.manage')
  publish() {
    return {};
  }

  @Get('unmarked')
  unmarked() {
    return {};
  }

  @Public()
  @Get('public')
  @RequirePermission('wedding.view')
  open() {
    return {};
  }
}

@Controller('misconfigured')
class MisconfiguredController {
  @Get()
  @RequirePermission('wedding.view')
  withoutWeddingId() {
    return {};
  }
}

@Controller('platform-probe')
class PlatformProbeController {
  @Get()
  @PlatformAdminOnly()
  open() {
    return {};
  }

  @Public()
  @Get('public')
  @PlatformAdminOnly()
  publicRoute() {
    return {};
  }

  @Get('with-permission')
  @PlatformAdminOnly()
  @RequirePermission('wedding.view')
  withPermission() {
    return {};
  }

  @Get(':weddingId')
  @PlatformAdminOnly()
  withWeddingId() {
    return {};
  }
}

type TestApp = Awaited<ReturnType<typeof startTestApp>>;
type Who = 'couple' | 'planner' | 'admin' | 'stranger';

let ctx: TestApp;
const data = testData(() => ctx.prisma);
const cookies = {} as Record<Who, string>;
let ours: string;
let theirs: string;

beforeAll(async () => {
  ctx = await startTestApp([
    ProbeWeddingController,
    MisconfiguredController,
    PlatformProbeController,
  ]);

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

afterAll(async () => {
  await data.cleanUp();
  await ctx.app.close();
});

const request = (who: Who | null, path: string, method = 'GET') =>
  fetch(`${ctx.url}${path}`, { method, headers: who ? { cookie: cookies[who] } : {} });

const status = async (who: Who | null, path: string, method = 'GET') =>
  (await request(who, path, method)).status;

describe('Доступ к свадьбе', () => {
  it.each([
    ['couple', 200, 201],
    ['planner', 200, 403],
    ['admin', 200, 201],
    ['stranger', 404, 404],
  ] as const)('%s: просмотр гостей %i, публикация %i', async (who, view, publish) => {
    expect(await status(who, `/weddings/${ours}/guests`)).toBe(view);
    expect(await status(who, `/weddings/${ours}/publish`, 'POST')).toBe(publish);
  });

  it.each(['couple', 'planner'] as const)('%s не получает ничего из чужой свадьбы', async (who) => {
    expect(await status(who, `/weddings/${theirs}/guests`)).toBe(404);
    expect(await status(who, `/weddings/${theirs}/publish`, 'POST')).toBe(404);
  });

  it('администратор платформы видит любую свадьбу', async () => {
    expect(await status('admin', `/weddings/${theirs}/guests`)).toBe(200);
  });

  it.each(['couple', 'admin'] as const)('%s: несуществующая свадьба — 404', async (who) => {
    expect(await status(who, `/weddings/${randomUUID()}/guests`)).toBe(404);
    expect(await status(who, '/weddings/not-a-uuid/guests')).toBe(404);
  });

  it('чужая и несуществующая свадьбы отвечают одинаково', async () => {
    const foreign = await request('couple', `/weddings/${theirs}/guests`);
    const missing = await request('couple', `/weddings/${randomUUID()}/guests`);

    expect(await foreign.json()).toEqual(await missing.json());
  });

  it('без сессии — 401', async () => {
    expect(await status(null, `/weddings/${ours}/guests`)).toBe(401);
  });

  it.each(['couple', 'admin', 'stranger'] as const)(
    '%s: маршрут свадьбы без указанного права закрыт',
    async (who) => {
      expect(await status(who, `/weddings/${ours}/unmarked`)).toBe(403);
    },
  );

  it('открытый маршрут свадьбы и право без :weddingId закрыты', async () => {
    expect(await status('admin', `/weddings/${ours}/public`)).toBe(403);
    expect(await status('admin', '/misconfigured')).toBe(403);
  });

  it.each([
    ['admin', 200],
    ['couple', 403],
    ['planner', 403],
    ['stranger', 403],
    [null, 401],
  ] as const)('маршрут только для администратора платформы: %s — %i', async (who, expected) => {
    expect(await status(who, '/platform-probe')).toBe(expected);
  });

  it('противоречиво настроенный маршрут администратора закрыт всем', async () => {
    expect(await status('admin', '/platform-probe/public')).toBe(403);
    expect(await status('admin', '/platform-probe/with-permission')).toBe(403);
    expect(await status('admin', `/platform-probe/${ours}`)).toBe(403);
  });

  it('GET /auth/me: у каждого свои свадьбы, у администратора — все', async () => {
    const list = async (who: Who) => {
      const body = (await (await request(who, '/auth/me')).json()) as {
        weddings: { id: string; role: string; permissions: string[] }[];
      };
      return body.weddings.filter(({ id }) => id === ours || id === theirs);
    };

    const [couple] = await list('couple');
    expect(couple).toMatchObject({ id: ours, role: 'COUPLE' });
    expect(couple?.permissions).toContain('site.publish');
    const [planner] = await list('planner');
    expect(planner).toMatchObject({ id: ours, role: 'PLANNER' });
    expect(planner?.permissions).toContain('site.publish');
    expect(planner?.permissions).not.toContain('members.manage');
    expect(await list('stranger')).toHaveLength(1);
    expect((await list('admin')).map(({ role }) => role)).toEqual([
      'PLATFORM_ADMIN',
      'PLATFORM_ADMIN',
    ]);
  });
});
