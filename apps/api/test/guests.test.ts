import { randomUUID } from 'node:crypto';
import { GUESTS_PER_WEDDING_LIMIT, type Guest, type Household } from '@wedding/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GuestsService } from '../src/modules/guests/guests.service.js';
import { call, login, sessionCookie, startTestApp, testData } from './helpers/test-app.js';

type TestApp = Awaited<ReturnType<typeof startTestApp>>;
type Who = 'couple' | 'planner' | 'admin' | 'stranger';

let ctx: TestApp;
const data = testData(() => ctx.prisma);
const cookies = {} as Record<Who, string>;
let ours: string;
let theirs: string;
let foreign: { householdId: string; guestId: string };

beforeAll(async () => {
  ctx = await startTestApp();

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
  await ctx.prisma.household.deleteMany({ where: { weddingId: { in: [ours, theirs] } } });
  const household = await ctx.prisma.household.create({
    data: {
      weddingId: theirs,
      name: 'Чужая семья',
      guests: { create: { firstName: 'Чужой' } },
    },
    include: { guests: true },
  });
  foreign = { householdId: household.id, guestId: household.guests[0]!.id };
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

const list = (who: Who = 'couple', wedding = ours) =>
  send<Household[]>(who, `/weddings/${wedding}/households`);

const createHousehold = (body: unknown, who: Who = 'couple') =>
  send<Household>(who, `/weddings/${ours}/households`, 'POST', body);

const householdPath = (id: string) => `/weddings/${ours}/households/${id}`;
const guestPath = (id: string) => `/weddings/${ours}/guests/${id}`;

async function family() {
  const { body } = await createHousehold({
    name: 'Ивановы',
    guests: [{ firstName: 'Иван' }, { firstName: 'Маша', isChild: true }],
  });
  return body;
}

const foreignRows = () =>
  ctx.prisma.household.findMany({ where: { weddingId: theirs }, include: { guests: true } });

describe('Семьи и гости', () => {
  it.each(['couple', 'planner', 'admin'] as const)('%s ведёт список гостей', async (who) => {
    const created = await createHousehold(
      {
        name: ' Петровы ',
        contactEmail: 'Family@Example.test',
        contactPhone: '',
        notes: '  ',
        guests: [{ firstName: 'Пётр', lastName: '' }],
      },
      who,
    );
    expect(created.status).toBe(201);
    expect(created.body).toEqual({
      id: expect.any(String),
      name: 'Петровы',
      contactEmail: 'family@example.test',
      contactPhone: null,
      notes: null,
      locale: null,
      guests: [
        {
          id: expect.any(String),
          householdId: created.body.id,
          firstName: 'Пётр',
          lastName: null,
          isChild: false,
          plusOneAllowed: false,
          notes: null,
        },
      ],
    });

    const guest = await send<Guest>(who, `${householdPath(created.body.id)}/guests`, 'POST', {
      firstName: 'Анна',
      lastName: 'Петрова',
    });
    expect(guest.status).toBe(201);
    const renamed = await send(who, guestPath(guest.body.id), 'PATCH', { isChild: true });
    expect(renamed.body).toMatchObject({ firstName: 'Анна', lastName: 'Петрова', isChild: true });
    expect((await send(who, guestPath(guest.body.id), 'DELETE')).status).toBe(204);
    const updated = await send(who, householdPath(created.body.id), 'PATCH', {
      contactEmail: '',
      notes: 'Стол у окна',
    });
    expect(updated.body).toMatchObject({
      name: 'Петровы',
      contactEmail: null,
      notes: 'Стол у окна',
    });
    expect((await send(who, householdPath(created.body.id), 'DELETE')).status).toBe(204);
    expect((await list()).body).toEqual([]);
  });

  it('список содержит только семьи своей свадьбы', async () => {
    const household = await family();

    const { status, body } = await list();

    expect(status).toBe(200);
    expect(body.map(({ id }) => id)).toEqual([household.id]);
    expect(body[0]?.guests.map(({ firstName }) => firstName).sort()).toEqual(['Иван', 'Маша']);
  });

  it('дата рождения не принимается и не отдаётся', async () => {
    const household = await family();
    const guest = household.guests[0]!;
    await ctx.prisma.guest.update({
      where: { id: guest.id },
      data: { birthDate: new Date('2020-01-01') },
    });

    expect(JSON.stringify((await list()).body)).not.toContain('birthDate');
    const patched = await send('couple', guestPath(guest.id), 'PATCH', {
      birthDate: '1999-01-01',
    });
    expect(patched.body).not.toHaveProperty('birthDate');
    const stored = await ctx.prisma.guest.findUniqueOrThrow({ where: { id: guest.id } });
    expect(stored.birthDate).toEqual(new Date('2020-01-01'));
  });

  it('переносит гостя в другую семью той же свадьбы', async () => {
    const household = await family();
    const other = (await createHousehold({ name: 'Сидоровы' })).body;
    const guest = household.guests[0]!;

    const moved = await send<Guest>('couple', guestPath(guest.id), 'PATCH', {
      householdId: other.id,
    });

    expect(moved.body.householdId).toBe(other.id);
  });

  it('с семьёй удаляются её гости', async () => {
    const household = await family();

    await send('couple', householdPath(household.id), 'DELETE');

    expect(await ctx.prisma.guest.count({ where: { weddingId: ours } })).toBe(0);
  });

  it.each([
    ['пустое имя семьи', { name: ' ' }],
    ['некорректный email', { name: 'X', contactEmail: 'test-user' }],
    ['гость без имени', { name: 'X', guests: [{ lastName: 'Y' }] }],
    ['слишком длинная заметка', { name: 'X', notes: 'а'.repeat(1001) }],
    ['слишком много гостей сразу', { name: 'X', guests: Array(21).fill({ firstName: 'Y' }) }],
  ])('%s — 400', async (_case, body) => {
    expect((await createHousehold(body)).status).toBe(400);
  });

  it('семью удалили, пока добавлялся гость, — 404, а не 500', async () => {
    // проверка семьи «успела» до удаления: дальше добавление упирается в базу
    vi.spyOn(
      ctx.app.get(GuestsService) as unknown as { checkHousehold: () => Promise<void> },
      'checkHousehold',
    ).mockResolvedValueOnce();

    const response = await send('couple', `${householdPath(randomUUID())}/guests`, 'POST', {
      firstName: 'Поздний',
    });

    expect(response.status).toBe(404);
  });

  it('нулевой символ в тексте — 400, а не 500', async () => {
    const { status } = await createHousehold({ name: `a${String.fromCharCode(0)}b` });

    expect(status).toBe(400);
  });

  it(`не больше ${GUESTS_PER_WEDDING_LIMIT} гостей на свадьбу`, async () => {
    const household = (await createHousehold({ name: 'Большая' })).body;
    await ctx.prisma.guest.createMany({
      data: Array.from({ length: GUESTS_PER_WEDDING_LIMIT - 1 }, (_, index) => ({
        weddingId: ours,
        householdId: household.id,
        firstName: `Гость ${index}`,
      })),
    });
    const addGuest = () =>
      send('couple', `${householdPath(household.id)}/guests`, 'POST', { firstName: 'Ещё' });

    expect(
      (await createHousehold({ name: 'X', guests: [{ firstName: 'a' }, { firstName: 'b' }] }))
        .status,
    ).toBe(409);
    expect((await addGuest()).status).toBe(201);
    expect((await addGuest()).status).toBe(409);
  });
});

describe('«+1»', () => {
  const solo = async (name = 'Олег') =>
    (await createHousehold({ name, guests: [{ firstName: name, plusOneAllowed: true }] })).body;
  const flags = async (householdId: string) =>
    (await list()).body
      .find(({ id }) => id === householdId)
      ?.guests.map(({ plusOneAllowed }) => plusOneAllowed);

  it('разрешается гостю, который в семье один, и снимается', async () => {
    const household = await solo();
    expect(household.guests[0]?.plusOneAllowed).toBe(true);

    const patched = await send<Guest>('couple', guestPath(household.guests[0]!.id), 'PATCH', {
      plusOneAllowed: false,
    });
    expect(patched.body.plusOneAllowed).toBe(false);
  });

  it('семье из нескольких человек не даётся', async () => {
    const { body } = await createHousehold({
      name: 'Михаил & Анна',
      guests: [{ firstName: 'Михаил', plusOneAllowed: true }, { firstName: 'Анна' }],
    });
    expect(body.guests.map(({ plusOneAllowed }) => plusOneAllowed)).toEqual([false, false]);

    const patched = await send<Guest>('couple', guestPath(body.guests[0]!.id), 'PATCH', {
      plusOneAllowed: true,
    });
    expect(patched.body.plusOneAllowed).toBe(false);
  });

  it('снимается, когда в семью добавляют второго человека', async () => {
    const household = await solo();

    const added = await send<Guest>('couple', `${householdPath(household.id)}/guests`, 'POST', {
      firstName: 'Анна',
      plusOneAllowed: true,
    });

    expect(added.body.plusOneAllowed).toBe(false);
    expect(await flags(household.id)).toEqual([false, false]);
  });

  it('снимается при переносе в чужую семью и остаётся при переносе в пустую', async () => {
    const first = await solo('Олег');
    const second = await solo('Анна');
    const empty = (await createHousehold({ name: 'Пустая' })).body;
    const guest = first.guests[0]!;
    const move = (householdId: string) =>
      send<Guest>('couple', guestPath(guest.id), 'PATCH', { householdId });

    expect((await move(empty.id)).body.plusOneAllowed).toBe(true);
    expect((await move(second.id)).body.plusOneAllowed).toBe(false);
    expect(await flags(second.id)).toEqual([false, false]);
  });
});

describe('Изоляция свадеб', () => {
  it('участник другой свадьбы не видит и не меняет её список', async () => {
    const before = await foreignRows();
    const base = `/weddings/${theirs}`;

    for (const who of ['couple', 'planner'] as const) {
      for (const [path, method, body] of [
        [`${base}/households`, 'GET'],
        [`${base}/households`, 'POST', { name: 'X' }],
        [`${base}/households/${foreign.householdId}`, 'PATCH', { name: 'X' }],
        [`${base}/households/${foreign.householdId}`, 'DELETE'],
        [`${base}/households/${foreign.householdId}/guests`, 'POST', { firstName: 'X' }],
        [`${base}/guests/${foreign.guestId}`, 'PATCH', { firstName: 'X' }],
        [`${base}/guests/${foreign.guestId}`, 'DELETE'],
      ] as const) {
        expect((await send(who, path, method, body)).status, `${method} ${path}`).toBe(404);
      }
    }
    expect(await foreignRows()).toEqual(before);
  });

  it('чужие семья и гость через адрес своей свадьбы — 404', async () => {
    const before = await foreignRows();

    for (const who of ['couple', 'admin'] as const) {
      for (const [path, method, body] of [
        [householdPath(foreign.householdId), 'PATCH', { name: 'X' }],
        [householdPath(foreign.householdId), 'DELETE'],
        [`${householdPath(foreign.householdId)}/guests`, 'POST', { firstName: 'X' }],
        [guestPath(foreign.guestId), 'PATCH', { firstName: 'X' }],
        [guestPath(foreign.guestId), 'DELETE'],
      ] as const) {
        expect((await send(who, path, method, body)).status, `${method} ${path}`).toBe(404);
      }
    }
    expect(await foreignRows()).toEqual(before);
  });

  it('перенос в семью чужой свадьбы невозможен', async () => {
    const household = await family();
    const guest = household.guests[0]!;

    for (const who of ['couple', 'admin'] as const) {
      const response = await send(who, guestPath(guest.id), 'PATCH', {
        householdId: foreign.householdId,
      });
      expect(response.status).toBe(404);
    }
    const stored = await ctx.prisma.guest.findUniqueOrThrow({ where: { id: guest.id } });
    expect(stored).toMatchObject({ weddingId: ours, householdId: household.id });
  });

  it('неизвестный и некорректный идентификаторы — 404', async () => {
    for (const id of [randomUUID(), 'not-a-uuid']) {
      expect((await send('couple', householdPath(id), 'DELETE')).status).toBe(404);
      expect((await send('couple', guestPath(id), 'DELETE')).status).toBe(404);
    }
  });

  it('без сессии — 401', async () => {
    expect((await send(null, `/weddings/${ours}/households`)).status).toBe(401);
  });
});
