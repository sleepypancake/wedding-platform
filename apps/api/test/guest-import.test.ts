import { randomUUID } from 'node:crypto';
import type {
  GuestImportReport,
  GuestImportResult,
  Household,
  ImportRow,
} from '@wedding/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { call, login, sessionCookie, startTestApp, testData } from './helpers/test-app.js';

type TestApp = Awaited<ReturnType<typeof startTestApp>>;
type Who = 'couple' | 'planner' | 'admin' | 'stranger';

let ctx: TestApp;
const data = testData(() => ctx.prisma);
const cookies = {} as Record<Who, string>;
let ours: string;
let theirs: string;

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
  await ctx.prisma.weddingSettings.deleteMany({ where: { weddingId: { in: [ours, theirs] } } });
  await ctx.prisma.weddingSettings.create({
    data: { weddingId: ours, languages: ['ru', 'en'] },
  });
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

const rows = (...items: Omit<ImportRow, 'row'>[]): ImportRow[] =>
  items.map((item, index) => ({ row: index + 2, ...item }));

const preview = (body: unknown, who: Who | null = 'couple', wedding = ours) =>
  send<GuestImportReport>(who, `/weddings/${wedding}/guests/import/preview`, 'POST', body);

const apply = (body: unknown, who: Who | null = 'couple', wedding = ours) =>
  send<GuestImportResult>(who, `/weddings/${wedding}/guests/import`, 'POST', body);

// предпросмотр, затем применение с теми же числами
async function importRows(items: ImportRow[], who: Who = 'couple') {
  const { body: report } = await preview({ rows: items }, who);
  return apply(
    { rows: items, expected: { households: report.newHouseholds, guests: report.newGuests } },
    who,
  );
}

const listHouseholds = (wedding = ours) =>
  ctx.prisma.household.findMany({
    where: { weddingId: wedding },
    include: { guests: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] } },
    orderBy: { name: 'asc' },
  });

const sample = () =>
  rows(
    { household: 'Петровы', firstName: 'Иван', lastName: 'Петров', phone: '+374 11 000001' },
    { household: 'Петровы', firstName: 'Мария', lastName: 'Петрова', isChild: 'нет' },
    { household: 'Петровы', firstName: 'Саша', isChild: 'да', guestNotes: 'без орехов' },
    { firstName: 'Олег', lastName: 'Сидоров', plusOne: 'да', email: 'test-user@example.test' },
    { firstName: 'Анна', locale: 'en' },
  );

describe('права', () => {
  it.each(['couple', 'planner', 'admin'] as const)('%s проверяет и добавляет', async (who) => {
    const items = rows({ firstName: 'Иван' });

    expect((await preview({ rows: items }, who)).status).toBe(200);
    expect((await apply({ rows: items, expected: { households: 1, guests: 1 } }, who)).status).toBe(
      200,
    );
  });

  it('без входа — 401, чужому — 404, ничего не записано', async () => {
    const items = rows({ firstName: 'Иван' });
    const expected = { households: 1, guests: 1 };

    expect((await preview({ rows: items }, null)).status).toBe(401);
    expect((await apply({ rows: items, expected }, null)).status).toBe(401);
    expect((await preview({ rows: items }, 'stranger')).status).toBe(404);
    expect((await apply({ rows: items, expected }, 'stranger')).status).toBe(404);
    expect(await listHouseholds()).toEqual([]);
  });

  it('участник свадьбы не добавляет гостей в чужую свадьбу', async () => {
    const items = rows({ firstName: 'Иван' });

    expect((await preview({ rows: items }, 'couple', theirs)).status).toBe(404);
    expect(
      (await apply({ rows: items, expected: { households: 1, guests: 1 } }, 'couple', theirs))
        .status,
    ).toBe(404);
    expect(await listHouseholds(theirs)).toEqual([]);
  });
});

describe('проверка формы запроса', () => {
  it.each([
    ['пустой список', { rows: [] }],
    ['нет строк', {}],
    ['лишнее поле строки', { rows: [{ row: 2, firstName: 'Иван', extra: 1 }] }],
    ['ячейка не текст', { rows: [{ row: 2, firstName: 5 }] }],
    ['плохой номер строки', { rows: [{ row: 0, firstName: 'Иван' }] }],
  ])('%s — 400', async (_name, body) => {
    expect((await preview(body)).status).toBe(400);
  });

  it('больше 1000 строк — 400', async () => {
    const many = Array.from({ length: 1001 }, (_, index) => ({ row: index + 2, firstName: 'А' }));

    expect((await preview({ rows: many })).status).toBe(400);
  });

  it('применение без ожидаемых чисел — 400', async () => {
    expect((await apply({ rows: rows({ firstName: 'Иван' }) })).status).toBe(400);
  });

  it('тысяча строк с заметками проходит: тело больше 100 КБ', async () => {
    const many = Array.from({ length: 1000 }, (_, index) => ({
      row: index + 2,
      firstName: `Гость${index}`,
      guestNotes: 'я'.repeat(300),
    }));

    const { status, body } = await preview({ rows: many });

    expect(status).toBe(200);
    expect(body.newGuests).toBe(1000);
  });

  it('слишком большое тело — 413', async () => {
    const huge = Array.from({ length: 1000 }, (_, index) => ({
      row: index + 2,
      firstName: 'я'.repeat(1001),
      guestNotes: 'я'.repeat(1001),
      householdNotes: 'я'.repeat(1001),
    }));

    expect((await preview({ rows: huge })).status).toBe(413);
  });
});

describe('предпросмотр', () => {
  it('отвечает отчётом и ничего не пишет', async () => {
    const { status, body } = await preview({
      rows: [
        ...sample(),
        { row: 20, firstName: 'Тест', isChild: 'дп' },
        { row: 21, lastName: 'Без имени' },
      ],
    });

    expect(status).toBe(200);
    expect(body).toEqual({
      rows: 7,
      newHouseholds: 3,
      newGuests: 5,
      guestsInExistingHouseholds: 0,
      duplicates: [],
      errors: [
        { row: 20, message: '«Ребёнок»: не понятно значение «дп», нужно да или нет' },
        { row: 21, message: 'Не указано имя' },
      ],
      warnings: [],
      limitMessage: null,
    });
    expect(await listHouseholds()).toEqual([]);
  });

  it('нулевой символ в ячейке — ошибка строки, а не 500', async () => {
    const { status, body } = await preview({
      rows: [
        { row: 2, firstName: 'Иван' },
        { row: 3, firstName: `Ма${String.fromCharCode(0)}ша` },
      ],
    });

    expect(status).toBe(200);
    expect(body.errors).toEqual([{ row: 3, message: '«Имя»: недопустимый символ' }]);
    expect(body.newGuests).toBe(1);
  });
});

describe('применение', () => {
  it('добавляет семьи и гостей по правилам ADR-02', async () => {
    const { status, body } = await importRows(sample());

    expect(status).toBe(200);
    expect(body.applied).toBe(true);
    expect(body.report).toMatchObject({ newHouseholds: 3, newGuests: 5 });

    const saved = await listHouseholds();
    expect(saved.map((household) => household.name)).toEqual(['Анна', 'Олег Сидоров', 'Петровы']);

    const petrovy = saved.find((household) => household.name === 'Петровы')!;
    expect(petrovy.contactPhone).toBe('+374 11 000001');
    expect(petrovy.guests.map((guest) => guest.firstName)).toEqual(['Иван', 'Мария', 'Саша']);
    expect(petrovy.guests.map((guest) => guest.isChild)).toEqual([false, false, true]);
    expect(petrovy.guests[2]!.notes).toBe('без орехов');

    const oleg = saved.find((household) => household.name === 'Олег Сидоров')!;
    expect(oleg.contactEmail).toBe('test-user@example.test');
    expect(oleg.guests[0]).toMatchObject({
      firstName: 'Олег',
      lastName: 'Сидоров',
      plusOneAllowed: true,
    });

    expect(saved.find((household) => household.name === 'Анна')!.locale).toBe('en');
  });

  it('новые гости видны в списке семей', async () => {
    await importRows(sample());

    const { body } = await send<Household[]>('couple', `/weddings/${ours}/households`);

    expect(body.map((household) => household.name)).toEqual(['Анна', 'Олег Сидоров', 'Петровы']);
    expect(body[2]!.guests).toHaveLength(3);
  });

  it('повторное применение того же файла ничего не добавляет', async () => {
    await importRows(sample());
    const again = await importRows(sample());

    expect(again.body.applied).toBe(true);
    expect(again.body.report).toMatchObject({ newHouseholds: 0, newGuests: 0 });
    expect(again.body.report.duplicates).toHaveLength(5);
    expect(await ctx.prisma.guest.count({ where: { weddingId: ours } })).toBe(5);
    expect(await ctx.prisma.household.count({ where: { weddingId: ours } })).toBe(3);
  });

  it('гость с ошибкой пропускается, остальные добавляются', async () => {
    const items = rows(
      { firstName: 'Иван' },
      { firstName: 'Мария', plusOne: 'может быть' },
      { firstName: 'Олег' },
    );

    const { body } = await importRows(items);

    expect(body.applied).toBe(true);
    expect(body.report.errors).toHaveLength(1);
    expect(
      (await ctx.prisma.guest.findMany({ where: { weddingId: ours } }))
        .map((g) => g.firstName)
        .sort(),
    ).toEqual(['Иван', 'Олег']);
  });

  it('формула в имени сохраняется как обычный текст', async () => {
    await importRows(rows({ firstName: '=1+1', guestNotes: '@SUM(A1)' }));

    const [guest] = await ctx.prisma.guest.findMany({ where: { weddingId: ours } });
    expect(guest).toMatchObject({ firstName: '=1+1', notes: '@SUM(A1)' });
  });

  it('не доверяет предпросмотру: добавится другое число — ничего не пишет', async () => {
    const items = sample();
    const { body: shown } = await preview({ rows: items });
    // между предпросмотром и применением кто-то внёс Олега
    await ctx.prisma.household.create({
      data: {
        weddingId: ours,
        name: 'Олег Сидоров',
        guests: { create: { firstName: 'Олег', lastName: 'Сидоров' } },
      },
    });

    const { status, body } = await apply({
      rows: items,
      expected: { households: shown.newHouseholds, guests: shown.newGuests },
    });

    expect(status).toBe(200);
    expect(body.applied).toBe(false);
    expect(body.report).toMatchObject({ newHouseholds: 2, newGuests: 4 });
    expect(body.report.duplicates).toHaveLength(1);
    expect(await ctx.prisma.household.count({ where: { weddingId: ours } })).toBe(1);
  });

  it('выдуманные «ожидаемые» числа не заставляют добавить лишнее', async () => {
    const { body } = await apply({ rows: sample(), expected: { households: 99, guests: 99 } });

    expect(body.applied).toBe(false);
    expect(await ctx.prisma.guest.count({ where: { weddingId: ours } })).toBe(0);
  });

  it('язык не из списка свадьбы остаётся пустым', async () => {
    const { body } = await importRows(rows({ firstName: 'Иван', locale: 'de' }));

    expect(body.report.warnings).toHaveLength(1);
    expect((await listHouseholds())[0]!.locale).toBeNull();
  });
});

describe('добавление в существующую семью', () => {
  async function existingFamily() {
    const household = await ctx.prisma.household.create({
      data: {
        weddingId: ours,
        name: 'Петровы',
        contactPhone: '+374 11 999999',
        guests: { create: [{ firstName: 'Иван' }, { firstName: 'Мария' }] },
      },
      include: { guests: true },
    });
    return household;
  }

  it('новый гость входит в семью, контакты семьи не меняются', async () => {
    const family = await existingFamily();

    const { body } = await importRows(
      rows(
        { household: 'петровы', firstName: 'Саша', isChild: 'да', phone: '+374 11 000002' },
        { household: 'Петровы', firstName: 'Иван' },
      ),
    );

    expect(body.applied).toBe(true);
    expect(body.report).toMatchObject({
      newHouseholds: 0,
      newGuests: 1,
      guestsInExistingHouseholds: 1,
    });
    expect(body.report.duplicates).toEqual([{ row: 3, message: 'Такой гость уже есть в семье' }]);

    const saved = (await listHouseholds())[0]!;
    expect(saved.id).toBe(family.id);
    expect(saved.contactPhone).toBe('+374 11 999999');
    // внесённые вместе имеют одно время создания, новый гость всегда после них
    const names = saved.guests.map((guest) => guest.firstName);
    expect(names.slice(0, 2).sort()).toEqual(['Иван', 'Мария']);
    expect(names[2]).toBe('Саша');
  });

  it('гость входит в приглашение семьи и оно помечается «состав изменился»', async () => {
    const family = await existingFamily();
    const invitation = await ctx.prisma.invitation.create({
      data: {
        weddingId: ours,
        householdId: family.id,
        tokenHash: randomUUID(),
        tokenEncrypted: 'test-token',
      },
    });
    await ctx.prisma.invitationMember.createMany({
      data: family.guests.map(({ id }) => ({
        weddingId: ours,
        householdId: family.id,
        invitationId: invitation.id,
        guestId: id,
      })),
    });

    await importRows(rows({ household: 'Петровы', firstName: 'Саша' }));

    const members = await ctx.prisma.invitationMember.findMany({
      where: { invitationId: invitation.id },
      include: { guest: true },
    });
    expect(members.map(({ guest }) => guest.firstName).sort()).toEqual(['Иван', 'Мария', 'Саша']);
    const updated = await ctx.prisma.invitation.findUniqueOrThrow({ where: { id: invitation.id } });
    expect(updated.membersChangedAt).not.toBeNull();
  });

  it('семья без приглашения: приглашений не появляется', async () => {
    await existingFamily();

    await importRows(rows({ household: 'Петровы', firstName: 'Саша' }));

    expect(await ctx.prisma.invitation.count({ where: { weddingId: ours } })).toBe(0);
  });

  it('«+1» снимается у единственного гостя семьи и в уже отправленном ответе', async () => {
    const solo = await ctx.prisma.household.create({
      data: {
        weddingId: ours,
        name: 'Иван',
        guests: { create: { firstName: 'Иван', plusOneAllowed: true } },
      },
      include: { guests: true },
    });
    const guest = solo.guests[0]!;
    const invitation = await ctx.prisma.invitation.create({
      data: { weddingId: ours, householdId: solo.id, tokenHash: randomUUID(), tokenEncrypted: 'x' },
    });
    await ctx.prisma.invitationMember.create({
      data: {
        weddingId: ours,
        householdId: solo.id,
        invitationId: invitation.id,
        guestId: guest.id,
      },
    });
    const rsvp = await ctx.prisma.rSVP.create({
      data: {
        weddingId: ours,
        invitationId: invitation.id,
        status: 'SUBMITTED',
        submittedAt: new Date(),
      },
    });
    await ctx.prisma.rSVPGuestResponse.create({
      data: {
        weddingId: ours,
        rsvpId: rsvp.id,
        invitationId: invitation.id,
        guestId: guest.id,
        attendanceStatus: 'ACCEPTED',
        plusOne: true,
        plusOneName: 'Анна',
      },
    });

    const { body } = await importRows(
      rows({ household: 'Иван', firstName: 'Мария', plusOne: 'да' }),
    );

    expect(body.report.warnings).toHaveLength(2);
    const people = await ctx.prisma.guest.findMany({ where: { weddingId: ours } });
    expect(people).toHaveLength(2);
    expect(people.every((person) => !person.plusOneAllowed)).toBe(true);
    const response = await ctx.prisma.rSVPGuestResponse.findFirstOrThrow({
      where: { guestId: guest.id },
    });
    expect(response).toMatchObject({ plusOne: false, plusOneName: null });
  });
});

describe('две свадьбы', () => {
  it('одинаковая семья в другой свадьбе не считается повтором', async () => {
    await ctx.prisma.household.create({
      data: {
        weddingId: theirs,
        name: 'Петровы',
        guests: { create: { firstName: 'Иван', lastName: 'Петров' } },
      },
    });

    const { body } = await importRows(
      rows({ household: 'Петровы', firstName: 'Иван', lastName: 'Петров' }),
    );

    expect(body.report).toMatchObject({ newGuests: 1, duplicates: [] });
    expect(await ctx.prisma.guest.count({ where: { weddingId: theirs } })).toBe(1);
    expect(await ctx.prisma.guest.count({ where: { weddingId: ours } })).toBe(1);
  });
});

describe('пределы', () => {
  async function fill(guests: number) {
    await ctx.prisma.household.create({
      data: {
        weddingId: ours,
        name: 'Большая',
        guests: {
          create: Array.from({ length: guests }, (_, index) => ({ firstName: `Г${index}` })),
        },
      },
    });
  }

  it('1000 гостей вместе с внесёнными — можно, на одного больше — нельзя', async () => {
    await fill(998);

    const ok = await importRows(rows({ firstName: 'А' }, { firstName: 'Б' }));
    expect(ok.body.applied).toBe(true);
    expect(await ctx.prisma.guest.count({ where: { weddingId: ours } })).toBe(1000);

    const over = await importRows(rows({ firstName: 'В' }));
    expect(over.body.applied).toBe(false);
    expect(over.body.report.limitMessage).toContain('Не больше 1000 гостей');
    expect(await ctx.prisma.guest.count({ where: { weddingId: ours } })).toBe(1000);
  });

  it('превышение — ничего не добавляется, даже то, что помещалось бы', async () => {
    await fill(999);

    const { body } = await importRows(rows({ firstName: 'А' }, { firstName: 'Б' }));

    expect(body.applied).toBe(false);
    expect(await ctx.prisma.guest.count({ where: { weddingId: ours } })).toBe(999);
  });

  it('предел семей: 1000 семей с внесёнными', async () => {
    await ctx.prisma.household.createMany({
      data: Array.from({ length: 1000 }, (_, index) => ({ weddingId: ours, name: `С${index}` })),
    });

    const { body } = await importRows(rows({ firstName: 'Иван' }));

    expect(body.applied).toBe(false);
    expect(body.report.limitMessage).toContain('Не больше 1000 семей');
  });

  it('тысяча гостей за раз добавляется целиком, порядок гостей в семье сохраняется', async () => {
    const many = Array.from({ length: 1000 }, (_, index) => ({
      row: index + 2,
      household: 'Все вместе',
      firstName: `Гость${String(index).padStart(4, '0')}`,
    }));

    const { body } = await importRows(many);

    expect(body.applied).toBe(true);
    const [household] = await listHouseholds();
    expect(household!.guests.map((guest) => guest.firstName)).toEqual(
      many.map((item) => item.firstName),
    );
  });
});

describe('надёжность', () => {
  it('сбой при записи откатывает всё', async () => {
    const items = sample();
    const { body: shown } = await preview({ rows: items });
    // сбой после того, как все гости записаны: откат должен их убрать
    const transaction = ctx.prisma.$transaction.bind(ctx.prisma) as (
      work: (tx: unknown) => Promise<unknown>,
      options?: unknown,
    ) => Promise<unknown>;
    vi.spyOn(ctx.prisma, '$transaction').mockImplementationOnce(((
      work: (tx: unknown) => Promise<unknown>,
      options?: unknown,
    ) =>
      transaction(async (tx) => {
        await work(tx);
        throw new Error('test database failure');
      }, options)) as never);

    const { status } = await apply({
      rows: items,
      expected: { households: shown.newHouseholds, guests: shown.newGuests },
    });
    expect(status).toBe(500);

    expect(await ctx.prisma.household.count({ where: { weddingId: ours } })).toBe(0);
    expect(await ctx.prisma.guest.count({ where: { weddingId: ours } })).toBe(0);
  });

  it('два одновременных применения одного файла: добавляет одно, второе видит повторы', async () => {
    const items = sample();
    const { body: shown } = await preview({ rows: items });
    const request = {
      rows: items,
      expected: { households: shown.newHouseholds, guests: shown.newGuests },
    };

    const results = await Promise.all([apply(request), apply(request)]);

    expect(results.map(({ body }) => body.applied).sort()).toEqual([false, true]);
    expect(await ctx.prisma.household.count({ where: { weddingId: ours } })).toBe(3);
    expect(await ctx.prisma.guest.count({ where: { weddingId: ours } })).toBe(5);
  });
});
