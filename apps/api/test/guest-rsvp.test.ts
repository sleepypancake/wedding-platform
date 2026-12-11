import type { GuestInvitation } from '@wedding/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GUEST_REQUESTS_PER_IP,
  GUEST_REQUESTS_PER_TOKEN,
} from '../src/modules/rsvp/guest-throttle.js';
import { RsvpService } from '../src/modules/rsvp/rsvp.service.js';
import { createToken, hashToken } from '../src/shared/secret-token.js';
import { startTestApp, testData } from './helpers/test-app.js';

type TestApp = Awaited<ReturnType<typeof startTestApp>>;

let ctx: TestApp;
const data = testData(() => ctx.prisma);
let ours: string;
let theirs: string;

const ids = {} as {
  ivan: string;
  masha: string;
  foreignGuest: string;
  menu: string;
  allergy: string;
  song: string;
  hidden: string;
  foreignQuestion: string;
};
let token: string;
let invitationId: string;

beforeAll(async () => {
  ctx = await startTestApp();
  ours = (await data.createWedding()).id;
  theirs = (await data.createWedding()).id;
});

afterAll(async () => {
  await data.cleanUp();
  await ctx.app.close();
});

// Приглашение с составом; токен хранится хешем
async function createInvitation(
  weddingId: string,
  householdId: string,
  guestIds: string[],
  invitationToken: string,
  extra: Record<string, unknown> = {},
) {
  const invitation = await ctx.prisma.invitation.create({
    data: {
      weddingId,
      householdId,
      tokenHash: hashToken(invitationToken),
      tokenEncrypted: 'test-token',
      ...extra,
    },
  });
  await ctx.prisma.invitationMember.createMany({
    data: guestIds.map((guestId) => ({
      weddingId,
      householdId,
      invitationId: invitation.id,
      guestId,
    })),
  });
  return invitation;
}

async function seed() {
  await ctx.prisma.household.deleteMany({ where: { weddingId: { in: [ours, theirs] } } });
  await ctx.prisma.rSVPQuestion.deleteMany({ where: { weddingId: { in: [ours, theirs] } } });
  await ctx.prisma.weddingSettings.deleteMany({ where: { weddingId: { in: [ours, theirs] } } });
  await ctx.prisma.weddingSettings.create({
    data: { weddingId: ours, languages: ['ru', 'en'] },
  });

  const household = await ctx.prisma.household.create({
    data: {
      weddingId: ours,
      name: 'Ивановы',
      contactEmail: 'secret-family@example.test',
      contactPhone: '+0000000',
      notes: 'заметка семьи',
      guests: {
        create: [
          {
            firstName: 'Иван',
            lastName: 'Иванов',
            notes: 'заметка о госте',
            birthDate: new Date('1990-01-01'),
            // порядок гостей в ответе — по времени добавления
            createdAt: new Date('2026-01-01T10:00:00Z'),
          },
          { firstName: 'Маша', isChild: true, createdAt: new Date('2026-01-01T10:00:01Z') },
        ],
      },
    },
    include: { guests: { orderBy: { createdAt: 'asc' } } },
  });
  const foreign = await ctx.prisma.household.create({
    data: { weddingId: theirs, name: 'Чужие', guests: { create: { firstName: 'Чужой' } } },
    include: { guests: true },
  });
  ids.ivan = household.guests[0]!.id;
  ids.masha = household.guests[1]!.id;
  ids.foreignGuest = foreign.guests[0]!.id;

  const question = async (
    weddingId: string,
    key: string,
    fields: Record<string, unknown>,
  ): Promise<string> =>
    (
      await ctx.prisma.rSVPQuestion.create({
        data: {
          weddingId,
          key,
          label: { ru: key },
          type: 'TEXT',
          scope: 'HOUSEHOLD',
          ...fields,
        } as never,
      })
    ).id;
  ids.menu = await question(ours, 'menu', {
    type: 'SINGLE_CHOICE',
    scope: 'GUEST',
    isRequired: true,
    sortOrder: 1,
    label: { ru: 'Меню', en: 'Menu' },
    config: {
      options: [
        { value: 'fish', label: { ru: 'Рыба', en: 'Fish' } },
        { value: 'meat', label: { ru: 'Мясо', en: 'Meat' } },
      ],
    },
  });
  ids.allergy = await question(ours, 'allergy', {
    type: 'MULTIPLE_CHOICE',
    scope: 'HOUSEHOLD',
    sortOrder: 2,
    config: {
      options: [
        { value: 'nuts', label: { ru: 'Орехи' } },
        { value: 'milk', label: { ru: 'Молоко' } },
      ],
    },
  });
  ids.song = await question(ours, 'song', { type: 'TEXT', scope: 'HOUSEHOLD', sortOrder: 3 });
  ids.hidden = await question(ours, 'hidden', {
    type: 'TEXT',
    scope: 'HOUSEHOLD',
    isActive: false,
  });
  ids.foreignQuestion = await question(theirs, 'foreign', { type: 'TEXT', scope: 'HOUSEHOLD' });

  token = createToken();
  const invitation = await createInvitation(
    ours,
    household.id,
    household.guests.map((guest) => guest.id),
    token,
    { status: 'SENT', sentAt: new Date() },
  );
  invitationId = invitation.id;
}

beforeEach(seed);

function guestCall(
  path: string,
  {
    method = 'GET',
    bearer = token,
    body,
    headers = {},
  }: {
    method?: string;
    bearer?: string | null;
    body?: unknown;
    headers?: Record<string, string>;
  } = {},
) {
  return fetch(`${ctx.url}${path}`, {
    method,
    headers: {
      ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const view = async (bearer: string | null = token) => {
  const response = await guestCall('/guest/invitation', { bearer });
  return { status: response.status, body: (await response.json()) as GuestInvitation };
};

const answer = (overrides: Record<string, unknown> = {}) => ({
  guests: [
    { guestId: ids.ivan, attendance: 'ACCEPTED' },
    { guestId: ids.masha, attendance: 'ACCEPTED' },
  ],
  answers: [
    { questionId: ids.menu, guestId: ids.ivan, value: 'fish' },
    { questionId: ids.menu, guestId: ids.masha, value: 'meat' },
  ],
  ...overrides,
});

const submit = async (body: unknown, bearer: string | null = token) => {
  const response = await guestCall('/guest/rsvp', { method: 'PUT', body, bearer });
  return {
    status: response.status,
    body: (await response.json()) as GuestInvitation & Record<string, unknown>,
  };
};

describe('GET /guest/invitation', () => {
  it('отдаёт гостю только нужное', async () => {
    const response = await guestCall('/guest/invitation');
    const body = (await response.json()) as GuestInvitation;

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(body).toEqual({
      weddingName: 'Test wedding',
      householdName: 'Ивановы',
      guests: [
        {
          id: ids.ivan,
          firstName: 'Иван',
          lastName: 'Иванов',
          isChild: false,
          plusOneAllowed: false,
        },
        { id: ids.masha, firstName: 'Маша', lastName: null, isChild: true, plusOneAllowed: false },
      ],
      questions: [
        {
          id: ids.menu,
          type: 'SINGLE_CHOICE',
          scope: 'GUEST',
          label: { ru: 'Меню', en: 'Menu' },
          isRequired: true,
          options: [
            { value: 'fish', label: { ru: 'Рыба', en: 'Fish' } },
            { value: 'meat', label: { ru: 'Мясо', en: 'Meat' } },
          ],
        },
        expect.objectContaining({ id: ids.allergy, type: 'MULTIPLE_CHOICE' }),
        expect.objectContaining({ id: ids.song, type: 'TEXT', options: [] }),
      ],
      languages: ['ru', 'en'],
      rsvpDeadline: null,
      closed: false,
      response: null,
    });
    const text = JSON.stringify(body);
    for (const secret of [
      'secret-family',
      '+0000000',
      'заметка',
      'birthDate',
      'Чужой',
      'Чужие',
      ids.hidden,
      'tokenHash',
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  it.each([
    ['без заголовка', () => null, {}],
    ['с неверным форматом', () => 'short', {}],
    ['с неизвестным токеном', () => createToken(), {}],
    ['с токеном в адресе вместо заголовка', () => null, { query: true }],
  ])(
    'негодный токен %s — одинаковый 404',
    async (_case, bearer, { query }: { query?: boolean }) => {
      const path = query ? `/guest/invitation?token=${token}` : '/guest/invitation';
      const response = await guestCall(path, { bearer: bearer() });

      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ message: 'Not Found', statusCode: 404 });
    },
  );

  it('отозванный и истёкший токен отвечают так же, как неизвестный', async () => {
    const unknown = await guestCall('/guest/invitation', { bearer: createToken() });
    const expected = await unknown.text();

    await ctx.prisma.invitation.update({
      where: { id: invitationId },
      data: { status: 'REVOKED' },
    });
    const revoked = await guestCall('/guest/invitation');
    await ctx.prisma.invitation.update({
      where: { id: invitationId },
      data: { status: 'SENT', expiresAt: new Date(Date.now() - 1000) },
    });
    const expired = await guestCall('/guest/invitation');

    for (const response of [revoked, expired]) {
      expect(response.status).toBe(404);
      expect(await response.text()).toBe(expected);
    }
  });

  it('первое открытие ставит «открыто» один раз', async () => {
    await view();
    const first = await ctx.prisma.invitation.findUniqueOrThrow({ where: { id: invitationId } });
    await view();
    const second = await ctx.prisma.invitation.findUniqueOrThrow({ where: { id: invitationId } });

    expect(first.status).toBe('OPENED');
    expect(first.openedAt).not.toBeNull();
    expect(second.openedAt).toEqual(first.openedAt);
  });

  it('открытие не понижает статус «ответил»', async () => {
    await submit(answer());
    await ctx.prisma.invitation.update({ where: { id: invitationId }, data: { openedAt: null } });

    await view();

    const stored = await ctx.prisma.invitation.findUniqueOrThrow({ where: { id: invitationId } });
    expect(stored.status).toBe('RESPONDED');
    expect(stored.openedAt).not.toBeNull();
  });

  it('одновременные открытия не ломают статус', async () => {
    const results = await Promise.all([view(), view(), view()]);

    expect(results.map(({ status }) => status)).toEqual([200, 200, 200]);
    expect(
      (await ctx.prisma.invitation.findUniqueOrThrow({ where: { id: invitationId } })).status,
    ).toBe('OPENED');
  });

  it('предпросмотр ссылки без токена в заголовке не открывает приглашение', async () => {
    await guestCall('/guest/invitation', { bearer: null });

    expect(
      (await ctx.prisma.invitation.findUniqueOrThrow({ where: { id: invitationId } })).openedAt,
    ).toBeNull();
  });
});

describe('PUT /guest/rsvp', () => {
  it('сохраняет ответ целиком и показывает его в приглашении', async () => {
    const { status, body } = await submit(
      answer({
        answers: [
          { questionId: ids.menu, guestId: ids.ivan, value: 'fish' },
          { questionId: ids.menu, guestId: ids.masha, value: 'meat' },
          { questionId: ids.allergy, value: ['nuts'] },
          { questionId: ids.song, value: '  Скрипка ' },
        ],
      }),
    );

    expect(status).toBe(200);
    expect(body.response).toMatchObject({
      guests: expect.arrayContaining([
        { guestId: ids.ivan, attendance: 'ACCEPTED', plusOne: false, plusOneName: null },
      ]),
      answers: expect.arrayContaining([
        { questionId: ids.song, guestId: null, value: 'Скрипка' },
        { questionId: ids.allergy, guestId: null, value: ['nuts'] },
        { questionId: ids.menu, guestId: ids.masha, value: 'meat' },
      ]),
    });
    expect(body.response?.answers).toHaveLength(4);
    const invitation = await ctx.prisma.invitation.findUniqueOrThrow({
      where: { id: invitationId },
    });
    expect(invitation.status).toBe('RESPONDED');
    expect((await view()).body.response).toEqual(body.response);
  });

  it('отказ не требует вопросов о госте', async () => {
    const { status } = await submit({
      guests: [
        { guestId: ids.ivan, attendance: 'ACCEPTED' },
        { guestId: ids.masha, attendance: 'DECLINED' },
      ],
      answers: [{ questionId: ids.menu, guestId: ids.ivan, value: 'fish' }],
    });

    expect(status).toBe(200);
  });

  it('«+1» у разрешённого гостя сохраняется с именем', async () => {
    const solo = await ctx.prisma.household.create({
      data: {
        weddingId: ours,
        name: 'Одиночка',
        guests: { create: { firstName: 'Пётр', plusOneAllowed: true } },
      },
      include: { guests: true },
    });
    const guest = solo.guests[0]!;
    const soloToken = createToken();
    await createInvitation(ours, solo.id, [guest.id], soloToken);

    const { status, body } = await submit(
      {
        guests: [
          { guestId: guest.id, attendance: 'ACCEPTED', plusOne: true, plusOneName: ' Анна ' },
        ],
        answers: [{ questionId: ids.menu, guestId: guest.id, value: 'meat' }],
      },
      soloToken,
    );

    expect(status).toBe(200);
    expect(body.response?.guests).toEqual([
      { guestId: guest.id, attendance: 'ACCEPTED', plusOne: true, plusOneName: 'Анна' },
    ]);
  });

  const bad: [string, () => Record<string, unknown>][] = [
    [
      'нет ответа за одного из гостей',
      () => answer({ guests: [{ guestId: ids.ivan, attendance: 'ACCEPTED' }] }),
    ],
    [
      'ответ за гостя чужой семьи',
      () =>
        answer({
          guests: [
            { guestId: ids.ivan, attendance: 'ACCEPTED' },
            { guestId: ids.masha, attendance: 'ACCEPTED' },
            { guestId: ids.foreignGuest, attendance: 'ACCEPTED' },
          ],
        }),
    ],
    [
      'ответ за гостя дважды',
      () =>
        answer({
          guests: [
            { guestId: ids.ivan, attendance: 'ACCEPTED' },
            { guestId: ids.ivan, attendance: 'DECLINED' },
            { guestId: ids.masha, attendance: 'ACCEPTED' },
          ],
        }),
    ],
    [
      'статус «не решил»',
      () =>
        answer({
          guests: [
            { guestId: ids.ivan, attendance: 'UNDECIDED' },
            { guestId: ids.masha, attendance: 'ACCEPTED' },
          ],
        }),
    ],
    [
      '«+1» у гостя без разрешения',
      () =>
        answer({
          guests: [
            { guestId: ids.ivan, attendance: 'ACCEPTED', plusOne: true },
            { guestId: ids.masha, attendance: 'ACCEPTED' },
          ],
        }),
    ],
    [
      'имя спутника без «+1»',
      () =>
        answer({
          guests: [
            { guestId: ids.ivan, attendance: 'ACCEPTED', plusOneName: 'Анна' },
            { guestId: ids.masha, attendance: 'ACCEPTED' },
          ],
        }),
    ],
    [
      'не отвечен обязательный вопрос',
      () => answer({ answers: [{ questionId: ids.menu, guestId: ids.ivan, value: 'fish' }] }),
    ],
    [
      'пустой ответ на обязательный вопрос',
      () =>
        answer({
          answers: [
            { questionId: ids.menu, guestId: ids.ivan, value: '' },
            { questionId: ids.menu, guestId: ids.masha, value: 'meat' },
          ],
        }),
    ],
    [
      'вариант, которого нет',
      () =>
        answer({
          answers: [
            { questionId: ids.menu, guestId: ids.ivan, value: 'soup' },
            { questionId: ids.menu, guestId: ids.masha, value: 'meat' },
          ],
        }),
    ],
    [
      'несколько вариантов в одиночном вопросе',
      () =>
        answer({
          answers: [
            { questionId: ids.menu, guestId: ids.ivan, value: ['fish'] },
            { questionId: ids.menu, guestId: ids.masha, value: 'meat' },
          ],
        }),
    ],
    [
      'повтор варианта в множественном',
      () =>
        answer({
          answers: [...answer().answers, { questionId: ids.allergy, value: ['nuts', 'nuts'] }],
        }),
    ],
    [
      'текст вместо числа/списка',
      () => answer({ answers: [...answer().answers, { questionId: ids.allergy, value: 'nuts' }] }),
    ],
    [
      'число в текстовом вопросе',
      () => answer({ answers: [...answer().answers, { questionId: ids.song, value: 5 }] }),
    ],
    [
      'слишком длинный текст',
      () =>
        answer({
          answers: [...answer().answers, { questionId: ids.song, value: 'а'.repeat(501) }],
        }),
    ],
    [
      'вопрос другой свадьбы',
      () =>
        answer({ answers: [...answer().answers, { questionId: ids.foreignQuestion, value: 'x' }] }),
    ],
    [
      'выключенный вопрос',
      () => answer({ answers: [...answer().answers, { questionId: ids.hidden, value: 'x' }] }),
    ],
    [
      'вопрос о семье с привязкой к гостю',
      () =>
        answer({
          answers: [...answer().answers, { questionId: ids.song, guestId: ids.ivan, value: 'x' }],
        }),
    ],
    [
      'вопрос о госте без гостя',
      () => answer({ answers: [{ questionId: ids.menu, value: 'fish' }] }),
    ],
    [
      'вопрос о госте для гостя чужой семьи',
      () =>
        answer({
          answers: [
            ...answer().answers,
            { questionId: ids.menu, guestId: ids.foreignGuest, value: 'fish' },
          ],
        }),
    ],
    [
      'тот же ответ дважды',
      () =>
        answer({
          answers: [
            ...answer().answers,
            { questionId: ids.menu, guestId: ids.ivan, value: 'meat' },
          ],
        }),
    ],
    ['пустое тело', () => ({})],
  ];

  it.each(bad)('%s — 400, ничего не сохраняется', async (_case, body) => {
    const { status } = await submit(body());

    expect(status).toBe(400);
    expect(await ctx.prisma.rSVP.count({ where: { invitationId } })).toBe(0);
    expect(
      (await ctx.prisma.invitation.findUniqueOrThrow({ where: { id: invitationId } })).status,
    ).toBe('SENT');
  });

  it('ответ о госте для того, кто не придёт, отклоняется', async () => {
    const { status } = await submit({
      guests: [
        { guestId: ids.ivan, attendance: 'ACCEPTED' },
        { guestId: ids.masha, attendance: 'DECLINED' },
      ],
      answers: [
        { questionId: ids.menu, guestId: ids.ivan, value: 'fish' },
        { questionId: ids.menu, guestId: ids.masha, value: 'meat' },
      ],
    });

    expect(status).toBe(400);
  });

  it('пустые ответы на необязательные вопросы считаются отсутствием', async () => {
    const { status, body } = await submit(
      answer({
        answers: [
          ...answer().answers,
          { questionId: ids.song, value: '   ' },
          { questionId: ids.allergy, value: [] },
        ],
      }),
    );

    expect(status).toBe(200);
    expect(body.response?.answers).toHaveLength(2);
  });

  it('токен чужого приглашения не позволяет ответить за гостя другой семьи', async () => {
    const foreignHousehold = await ctx.prisma.household.findFirstOrThrow({
      where: { weddingId: theirs },
    });
    const foreignToken = createToken();
    await createInvitation(theirs, foreignHousehold.id, [ids.foreignGuest], foreignToken);

    const ours = await submit(
      { guests: [{ guestId: ids.foreignGuest, attendance: 'ACCEPTED' }], answers: [] },
      token,
    );
    const theirsView = await view(foreignToken);

    expect(ours.status).toBe(400);
    expect(await ctx.prisma.rSVPGuestResponse.count({ where: { guestId: ids.foreignGuest } })).toBe(
      0,
    );
    expect(theirsView.body.householdName).toBe('Чужие');
    expect(JSON.stringify(theirsView.body)).not.toContain('Иван');
  });

  it('без токена, с неизвестным и отозванным токеном — 404', async () => {
    expect((await submit(answer(), null)).status).toBe(404);
    expect((await submit(answer(), createToken())).status).toBe(404);
    await ctx.prisma.invitation.update({
      where: { id: invitationId },
      data: { status: 'REVOKED' },
    });
    expect((await submit(answer())).status).toBe(404);
    expect(await ctx.prisma.rSVP.count({ where: { invitationId } })).toBe(0);
  });

  it('запрос браузера с чужого сайта отклоняется: гость ходит через сервер сайта', async () => {
    const response = await guestCall('/guest/rsvp', {
      method: 'PUT',
      body: answer(),
      headers: { origin: 'https://evil.example.test', 'sec-fetch-site': 'cross-site' },
    });

    expect(response.status).toBe(403);
  });

  describe('изменение ответа', () => {
    it('повтор того же ответа ничего не меняет: ни новой версии в истории, ни даты', async () => {
      const first = await submit(answer());
      const second = await submit(answer());

      expect(second.status).toBe(200);
      expect(second.body.response).toEqual(first.body.response);
      // первая версия — единственная
      expect(await ctx.prisma.rSVPHistory.count({ where: { rsvp: { invitationId } } })).toBe(1);
      expect(await ctx.prisma.rSVPGuestResponse.count({ where: { invitationId } })).toBe(2);
    });

    it('новый ответ заменяет прежний; каждая версия уходит в историю с автором-гостем', async () => {
      await submit(answer());
      const changed = await submit(
        answer({
          guests: [
            { guestId: ids.ivan, attendance: 'DECLINED' },
            { guestId: ids.masha, attendance: 'DECLINED' },
          ],
          answers: [],
        }),
      );

      expect(changed.status).toBe(200);
      expect(changed.body.response?.guests.map(({ attendance }) => attendance)).toEqual([
        'DECLINED',
        'DECLINED',
      ]);
      expect(changed.body.response?.answers).toEqual([]);
      const rsvp = await ctx.prisma.rSVP.findFirstOrThrow({
        where: { invitationId },
        include: { history: { orderBy: { createdAt: 'asc' } } },
      });
      expect(rsvp.history).toHaveLength(2);
      expect(rsvp.history.map(({ source, actorUserId }) => ({ source, actorUserId }))).toEqual([
        { source: 'GUEST', actorUserId: null },
        { source: 'GUEST', actorUserId: null },
      ]);
      expect(rsvp.history[1]?.snapshot).toEqual(changed.body.response);
      expect(rsvp.history[0]?.snapshot).toMatchObject({
        guests: expect.arrayContaining([
          { guestId: ids.ivan, attendance: 'ACCEPTED', plusOne: false, plusOneName: null },
        ]),
        answers: expect.arrayContaining([
          { questionId: ids.menu, guestId: ids.ivan, value: 'fish' },
        ]),
      });
      expect(await ctx.prisma.rSVPAnswer.count({ where: { rsvpId: rsvp.id } })).toBe(0);
    });

    it('сбой записи истории откатывает всё: прежний ответ цел', async () => {
      const first = await submit(answer());
      vi.spyOn(
        ctx.app.get(RsvpService) as unknown as { writeHistory: () => Promise<void> },
        'writeHistory',
      ).mockRejectedValueOnce(new Error('test failure'));

      const failed = await submit(
        answer({
          guests: [
            { guestId: ivanDeclined(), attendance: 'DECLINED' },
            { guestId: ids.masha, attendance: 'DECLINED' },
          ],
          answers: [],
        }),
      );

      expect(failed.status).toBe(500);
      expect((await view()).body.response).toEqual(first.body.response);
      expect(await ctx.prisma.rSVPHistory.count({ where: { rsvp: { invitationId } } })).toBe(1);
      expect(await ctx.prisma.rSVPGuestResponse.count({ where: { invitationId } })).toBe(2);
      expect(await ctx.prisma.rSVPAnswer.count({ where: { invitationId } })).toBe(2);
    });

    it('одновременные отправки ждут друг друга и не оставляют лишнего', async () => {
      const variants = ['ACCEPTED', 'DECLINED', 'ACCEPTED', 'DECLINED', 'ACCEPTED'] as const;
      const results = await Promise.all(
        variants.map((attendance) =>
          submit({
            guests: [
              { guestId: ids.ivan, attendance },
              { guestId: ids.masha, attendance: 'DECLINED' },
            ],
            answers:
              attendance === 'ACCEPTED'
                ? [{ questionId: ids.menu, guestId: ids.ivan, value: 'fish' }]
                : [],
          }),
        ),
      );

      expect(results.map(({ status }) => status)).toEqual([200, 200, 200, 200, 200]);
      expect(await ctx.prisma.rSVP.count({ where: { invitationId } })).toBe(1);
      expect(await ctx.prisma.rSVPGuestResponse.count({ where: { invitationId } })).toBe(2);
      const rsvp = await ctx.prisma.rSVP.findFirstOrThrow({ where: { invitationId } });
      const accepted = await ctx.prisma.rSVPGuestResponse.findFirstOrThrow({
        where: { rsvpId: rsvp.id, guestId: ids.ivan },
      });
      const answers = await ctx.prisma.rSVPAnswer.count({ where: { rsvpId: rsvp.id } });
      expect(answers).toBe(accepted.attendanceStatus === 'ACCEPTED' ? 1 : 0);
    });

    it('отметка «состав изменился» снимается после ответа', async () => {
      await ctx.prisma.invitation.update({
        where: { id: invitationId },
        data: { membersChangedAt: new Date() },
      });

      await submit(answer());

      expect(
        (await ctx.prisma.invitation.findUniqueOrThrow({ where: { id: invitationId } }))
          .membersChangedAt,
      ).toBeNull();
    });

    it('гость, добавленный в семью после ответа, должен ответить заново', async () => {
      await submit(answer());
      const added = await ctx.prisma.guest.create({
        data: {
          weddingId: ours,
          householdId: (
            await ctx.prisma.invitation.findUniqueOrThrow({ where: { id: invitationId } })
          ).householdId,
          firstName: 'Новый',
        },
      });
      await ctx.prisma.invitationMember.create({
        data: { weddingId: ours, householdId: added.householdId, invitationId, guestId: added.id },
      });

      expect((await submit(answer())).status).toBe(400);
      const complete = await submit(
        answer({
          guests: [...answer().guests, { guestId: added.id, attendance: 'DECLINED' }],
        }),
      );
      expect(complete.status).toBe(200);
    });
  });

  describe('срок ответа', () => {
    it('после срока — 409, ответ только читается', async () => {
      await submit(answer());
      await ctx.prisma.weddingSettings.update({
        where: { weddingId: ours },
        data: { rsvpDeadline: new Date(Date.now() - 60_000) },
      });

      const late = await submit(
        answer({
          guests: [
            { guestId: ids.ivan, attendance: 'DECLINED' },
            { guestId: ids.masha, attendance: 'DECLINED' },
          ],
          answers: [],
        }),
      );
      const { status, body } = await view();

      expect(late.status).toBe(409);
      expect(status).toBe(200);
      expect(body.closed).toBe(true);
      expect(body.rsvpDeadline).not.toBeNull();
      expect(body.response?.guests.map(({ attendance }) => attendance)).toEqual([
        'ACCEPTED',
        'ACCEPTED',
      ]);
    });

    it('до срока и без срока ответ принимается', async () => {
      await ctx.prisma.weddingSettings.update({
        where: { weddingId: ours },
        data: { rsvpDeadline: new Date(Date.now() + 3_600_000) },
      });
      expect((await submit(answer())).status).toBe(200);
      await ctx.prisma.weddingSettings.update({
        where: { weddingId: ours },
        data: { rsvpDeadline: null },
      });
      expect((await submit(answer())).status).toBe(200);
      expect((await view()).body.closed).toBe(false);
    });
  });
});

function ivanDeclined() {
  return ids.ivan;
}

describe('Лимиты запросов гостя', () => {
  it('по токену: сверх лимита — 429, чужой токен не страдает', async () => {
    const noisy = createToken();
    const statuses: number[] = [];
    for (let index = 0; index < GUEST_REQUESTS_PER_TOKEN + 2; index += 1) {
      statuses.push((await guestCall('/guest/invitation', { bearer: noisy })).status);
    }

    expect(statuses.slice(0, GUEST_REQUESTS_PER_TOKEN).every((status) => status === 404)).toBe(
      true,
    );
    expect(statuses.slice(GUEST_REQUESTS_PER_TOKEN)).toEqual([429, 429]);
    expect((await guestCall('/guest/invitation', { bearer: token })).status).toBe(200);
  });

  // последним: счётчик адреса общий для всех гостей и дальше не сбрасывается
  it('по адресу: сверх лимита — 429 даже с новыми токенами', async () => {
    const results: number[] = [];
    // пачками: сотни одновременных соединений сервер тестов не принимает
    for (let sent = 0; sent < GUEST_REQUESTS_PER_IP + 20; sent += 40) {
      results.push(
        ...(await Promise.all(
          Array.from({ length: Math.min(40, GUEST_REQUESTS_PER_IP + 20 - sent) }, () =>
            guestCall('/guest/rsvp', { method: 'PUT', bearer: createToken(), body: answer() }).then(
              ({ status }) => status,
            ),
          ),
        )),
      );
    }

    // часть лимита потратили предыдущие тесты этого файла
    expect(results.filter((status) => status === 404).length).toBeLessThanOrEqual(
      GUEST_REQUESTS_PER_IP,
    );
    expect(results.filter((status) => status === 429).length).toBeGreaterThanOrEqual(20);
    expect(results.at(-1)).toBe(429);
  });
});
