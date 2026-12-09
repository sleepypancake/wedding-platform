import { randomUUID } from 'node:crypto';
import type { Question } from '@wedding/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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
  await ctx.prisma.weddingSettings.createMany({
    data: [
      { weddingId: ours, languages: ['ru', 'en'] },
      { weddingId: theirs, languages: ['ru'] },
    ],
  });
  for (const [who, user] of Object.entries(users)) {
    cookies[who as Who] = sessionCookie(await login(ctx.url, user.email));
  }
});

beforeEach(async () => {
  await ctx.prisma.rSVPQuestion.deleteMany({ where: { weddingId: { in: [ours, theirs] } } });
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
  wedding = ours,
) =>
  call<T>(ctx.url, `/weddings/${wedding}/questions${path}`, {
    method,
    body,
    cookie: who ? cookies[who] : undefined,
  });

const text = { type: 'TEXT', scope: 'HOUSEHOLD', label: { ru: 'Пожелания' } };
const choice = {
  type: 'SINGLE_CHOICE',
  scope: 'GUEST',
  label: { ru: 'Меню', en: 'Menu' },
  isRequired: true,
  options: [{ label: { ru: 'Рыба', en: 'Fish' } }, { label: { ru: 'Мясо', en: 'Meat' } }],
};

const add = async (body: unknown = text, who: Who = 'couple') =>
  (await send<Question>(who, '', 'POST', body)).body;

describe('Права на вопросы', () => {
  it.each([
    ['GET', ''],
    ['POST', ''],
    ['POST', '/reorder'],
    ['PATCH', `/${randomUUID()}`],
    ['DELETE', `/${randomUUID()}`],
  ])('%s %s: без входа — 401, чужому — 404', async (method, path) => {
    const body = method === 'GET' || method === 'DELETE' ? undefined : {};
    expect((await send(null, path, method, body)).status).toBe(401);
    expect((await send('stranger', path, method, body)).status).toBe(404);
  });

  it.each(['couple', 'planner', 'admin'] as const)('%s ведёт анкету', async (who) => {
    const created = await send<Question>(who, '', 'POST', text);
    expect(created.status).toBe(201);
    const id = created.body.id;

    expect((await send<Question[]>(who, '')).body.map((question) => question.id)).toEqual([id]);
    expect((await send(who, `/${id}`, 'PATCH', { isRequired: true })).status).toBe(200);
    expect((await send(who, `/${id}`, 'DELETE')).status).toBe(204);
  });

  it('вопросы другой свадьбы недоступны', async () => {
    const foreign = (await send<Question>('stranger', '', 'POST', text, theirs)).body;

    expect((await send('couple', `/${foreign.id}`, 'PATCH', { isActive: false })).status).toBe(404);
    expect((await send('couple', `/${foreign.id}`, 'DELETE')).status).toBe(404);
    expect((await send<Question[]>('couple', '')).body).toEqual([]);
    expect(await ctx.prisma.rSVPQuestion.count({ where: { id: foreign.id } })).toBe(1);
  });
});

describe('Создание и изменение', () => {
  it('создаёт вопрос; ключ и значения вариантов назначает API', async () => {
    const question = await add(choice);

    expect(question).toEqual({
      id: expect.any(String),
      type: 'SINGLE_CHOICE',
      scope: 'GUEST',
      label: { ru: 'Меню', en: 'Menu' },
      isRequired: true,
      isActive: true,
      sortOrder: 1,
      options: [
        { value: expect.stringMatching(/^o\w{6}$/), label: { ru: 'Рыба', en: 'Fish' } },
        { value: expect.stringMatching(/^o\w{6}$/), label: { ru: 'Мясо', en: 'Meat' } },
      ],
      hasAnswers: false,
    });
    expect(question.options[0]?.value).not.toBe(question.options[1]?.value);
  });

  it('вопросы идут по порядку добавления', async () => {
    const first = await add({ ...text, label: { ru: 'Один' } });
    const second = await add({ ...text, label: { ru: 'Два' } });

    expect((await send<Question[]>('couple', '')).body.map(({ id }) => id)).toEqual([
      first.id,
      second.id,
    ]);
  });

  it.each([
    ['нет текста на основном языке', { ...text, label: { en: 'Only English' } }],
    ['пустой текст', { ...text, label: { ru: '  ' } }],
    ['неизвестный тип', { ...text, type: 'RADIO' }],
    ['выбор без вариантов', { ...choice, options: undefined }],
    ['выбор с одним вариантом', { ...choice, options: [{ label: { ru: 'Один' } }] }],
    [
      'вариант без основного языка',
      { ...choice, options: [{ label: { ru: 'А' } }, { label: { en: 'B' } }] },
    ],
    [
      'варианты у текстового вопроса',
      { ...text, options: [{ label: { ru: 'А' } }, { label: { ru: 'Б' } }] },
    ],
    [
      'слишком много вариантов',
      { ...choice, options: Array.from({ length: 21 }, (_, i) => ({ label: { ru: `В${i}` } })) },
    ],
    ['неверный код языка в тексте', { ...text, label: { ru: 'Да', Русский: 'Да' } }],
    [
      'заданное значение нового варианта',
      { ...choice, options: [{ value: 'fish', label: { ru: 'А' } }, { label: { ru: 'Б' } }] },
    ],
  ])('%s — 400', async (_case, body) => {
    expect((await send('couple', '', 'POST', body)).status).toBe(400);
    expect(await ctx.prisma.rSVPQuestion.count({ where: { weddingId: ours } })).toBe(0);
  });

  it('основной язык берётся из настроек свадьбы', async () => {
    await ctx.prisma.weddingSettings.update({
      where: { weddingId: ours },
      data: { languages: ['en', 'ru'] },
    });
    try {
      expect((await send('couple', '', 'POST', text)).status).toBe(400);
      expect((await send('couple', '', 'POST', { ...text, label: { en: 'Wishes' } })).status).toBe(
        201,
      );
    } finally {
      await ctx.prisma.weddingSettings.update({
        where: { weddingId: ours },
        data: { languages: ['ru', 'en'] },
      });
    }
  });

  it('предел списка — 409', async () => {
    await ctx.prisma.rSVPQuestion.createMany({
      data: Array.from({ length: 50 }, (_, index) => ({
        weddingId: ours,
        key: `k${index}`,
        type: 'TEXT' as const,
        scope: 'HOUSEHOLD' as const,
        label: { ru: `В${index}` },
        sortOrder: index,
      })),
    });

    expect((await send('couple', '', 'POST', text)).status).toBe(409);
  });

  it('PATCH меняет текст, обязательность и включённость; тип и область не меняются', async () => {
    const question = await add(choice);

    const patched = await send<Question>('couple', `/${question.id}`, 'PATCH', {
      label: { ru: 'Основное', en: 'Main' },
      isRequired: false,
      isActive: false,
      type: 'TEXT',
      scope: 'HOUSEHOLD',
    });

    expect(patched.body).toMatchObject({
      type: 'SINGLE_CHOICE',
      scope: 'GUEST',
      label: { ru: 'Основное', en: 'Main' },
      isRequired: false,
      isActive: false,
    });
    expect(patched.body.options).toEqual(question.options);
  });

  it('варианты: существующие сохраняют значение, новые получают своё', async () => {
    const question = await add(choice);
    const [fish, meat] = question.options as [Question['options'][0], Question['options'][0]];

    const patched = await send<Question>('couple', `/${question.id}`, 'PATCH', {
      options: [
        { value: meat.value, label: { ru: 'Говядина' } },
        { value: fish.value, label: fish.label },
        { label: { ru: 'Овощи' } },
      ],
    });

    expect(patched.status).toBe(200);
    expect(patched.body.options.map(({ value }) => value).slice(0, 2)).toEqual([
      meat.value,
      fish.value,
    ]);
    expect(patched.body.options[0]?.label).toEqual({ ru: 'Говядина' });
    expect(patched.body.options[2]?.value).not.toBe(fish.value);
  });

  it.each([
    [
      'чужое значение варианта',
      (values: string[]) => [
        { value: 'other', label: { ru: 'А' } },
        { value: values[0], label: { ru: 'Б' } },
      ],
    ],
    [
      'повтор значения',
      (values: string[]) => [
        { value: values[0], label: { ru: 'А' } },
        { value: values[0], label: { ru: 'Б' } },
      ],
    ],
    ['меньше двух вариантов', (values: string[]) => [{ value: values[0], label: { ru: 'А' } }]],
  ])('PATCH вариантов: %s — 400', async (_case, build) => {
    const question = await add(choice);

    const response = await send('couple', `/${question.id}`, 'PATCH', {
      options: build(question.options.map(({ value }) => value)),
    });

    expect(response.status).toBe(400);
  });

  it('вариант, который выбрали гости, убрать нельзя, а переименовать можно', async () => {
    const question = await add(choice);
    const [fish, meat] = question.options as [Question['options'][0], Question['options'][0]];
    await answerQuestion(question.id, fish.value);

    const removed = await send('couple', `/${question.id}`, 'PATCH', {
      options: [{ value: meat.value, label: meat.label }, { label: { ru: 'Овощи' } }],
    });
    const renamed = await send('couple', `/${question.id}`, 'PATCH', {
      options: [
        { value: fish.value, label: { ru: 'Лосось' } },
        { value: meat.value, label: meat.label },
      ],
    });

    expect(removed.status).toBe(409);
    expect(renamed.status).toBe(200);
  });
});

async function answerQuestion(questionId: string, value: unknown) {
  const household = await ctx.prisma.household.create({
    data: { weddingId: ours, name: 'Ивановы', guests: { create: { firstName: 'Иван' } } },
    include: { guests: true },
  });
  const guest = household.guests[0]!;
  const invitation = await ctx.prisma.invitation.create({
    data: {
      weddingId: ours,
      householdId: household.id,
      tokenHash: randomUUID(),
      tokenEncrypted: 'test-token',
    },
  });
  await ctx.prisma.invitationMember.create({
    data: {
      weddingId: ours,
      householdId: household.id,
      invitationId: invitation.id,
      guestId: guest.id,
    },
  });
  const rsvp = await ctx.prisma.rSVP.create({
    data: { weddingId: ours, invitationId: invitation.id, status: 'SUBMITTED' },
  });
  await ctx.prisma.rSVPAnswer.create({
    data: {
      weddingId: ours,
      invitationId: invitation.id,
      rsvpId: rsvp.id,
      questionId,
      guestId: guest.id,
      value: value as never,
    },
  });
  return household.id;
}

describe('Удаление и выключение', () => {
  it('вопрос без ответов удаляется', async () => {
    const question = await add();

    expect((await send('couple', `/${question.id}`, 'DELETE')).status).toBe(204);
    expect((await send('couple', `/${question.id}`, 'DELETE')).status).toBe(404);
  });

  it('вопрос с ответами не удаляется, ответы целы, а выключить можно', async () => {
    const question = await add(choice);
    const householdId = await answerQuestion(question.id, question.options[0]!.value);

    const removed = await send('couple', `/${question.id}`, 'DELETE');
    const listed = (await send<Question[]>('couple', '')).body[0];
    const disabled = await send<Question>('couple', `/${question.id}`, 'PATCH', {
      isActive: false,
    });

    expect(removed.status).toBe(409);
    expect(listed).toMatchObject({ id: question.id, hasAnswers: true });
    expect(disabled.body).toMatchObject({ isActive: false, hasAnswers: true });
    expect(await ctx.prisma.rSVPAnswer.count({ where: { questionId: question.id } })).toBe(1);
    expect(householdId).toBeTruthy();
  });

  it('идентификатор не UUID — 404', async () => {
    expect((await send('couple', '/not-an-id', 'DELETE')).status).toBe(404);
    expect((await send('couple', '/not-an-id', 'PATCH', {})).status).toBe(404);
  });
});

describe('Порядок', () => {
  it('задаётся списком идентификаторов', async () => {
    const [a, b, c] = [
      await add({ ...text, label: { ru: 'А' } }),
      await add({ ...text, label: { ru: 'Б' } }),
      await add({ ...text, label: { ru: 'В' } }),
    ] as [Question, Question, Question];

    const reordered = await send<Question[]>('couple', '/reorder', 'POST', {
      questionIds: [c.id, a.id, b.id],
    });

    expect(reordered.status).toBe(200);
    expect(reordered.body.map(({ id }) => id)).toEqual([c.id, a.id, b.id]);
    expect((await send<Question[]>('couple', '')).body.map(({ id }) => id)).toEqual([
      c.id,
      a.id,
      b.id,
    ]);
    const next = await add({ ...text, label: { ru: 'Г' } });
    expect((await send<Question[]>('couple', '')).body.at(-1)?.id).toBe(next.id);
  });

  it.each([
    ['не все вопросы', (ids: string[]) => ids.slice(1)],
    ['повтор', (ids: string[]) => [ids[0]!, ids[0]!]],
    ['лишний вопрос', (ids: string[]) => [...ids, randomUUID()]],
  ])('%s — 400, порядок прежний', async (_case, build) => {
    const first = await add({ ...text, label: { ru: 'А' } });
    const second = await add({ ...text, label: { ru: 'Б' } });

    const response = await send('couple', '/reorder', 'POST', {
      questionIds: build([first.id, second.id]),
    });

    expect(response.status).toBe(400);
    expect((await send<Question[]>('couple', '')).body.map(({ id }) => id)).toEqual([
      first.id,
      second.id,
    ]);
  });

  it('вопрос другой свадьбы в порядке — 400', async () => {
    const foreign = (await send<Question>('stranger', '', 'POST', text, theirs)).body;
    const own = await add();

    const response = await send('couple', '/reorder', 'POST', {
      questionIds: [own.id, foreign.id],
    });

    expect(response.status).toBe(400);
  });
});
