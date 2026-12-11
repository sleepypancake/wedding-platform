import { describe, expect, it } from 'vitest';
import {
  householdResponseSchema,
  RSVP_HISTORY_LIMIT,
  rsvpCheckModeSchema,
  rsvpHistoryEntrySchema,
  rsvpHistorySchema,
  submitRsvpRequestSchema,
} from './rsvp.js';

const guestId = '00000000-0000-4000-8000-000000000001';
const questionId = '00000000-0000-4000-8000-000000000002';

const version = (overrides: Record<string, unknown> = {}) => ({
  id: '00000000-0000-4000-8000-000000000003',
  createdAt: '2026-12-11T10:00:00.000Z',
  source: 'GUEST',
  author: null,
  snapshot: {
    submittedAt: '2026-12-11T10:00:00.000Z',
    guests: [{ guestId, attendance: 'ACCEPTED', plusOne: true, plusOneName: 'Спутник' }],
    answers: [{ questionId, guestId: null, value: 'vegan' }],
  },
  ...overrides,
});

describe('версия истории ответа', () => {
  it('версия гостя, участника и запись до истории проходят', () => {
    expect(rsvpHistoryEntrySchema.safeParse(version()).success).toBe(true);
    expect(
      rsvpHistoryEntrySchema.safeParse(version({ source: 'ADMIN', author: 'couple@example.test' }))
        .success,
    ).toBe(true);
    expect(rsvpHistoryEntrySchema.safeParse(version({ source: null })).success).toBe(true);
  });

  it('неизвестный автор-источник и ответ без гостей в неверном виде не проходят', () => {
    expect(rsvpHistoryEntrySchema.safeParse(version({ source: 'IMPORT' })).success).toBe(false);
    expect(rsvpHistoryEntrySchema.safeParse(version({ snapshot: { guests: 'нет' } })).success).toBe(
      false,
    );
  });

  it(`список версий — не больше ${RSVP_HISTORY_LIMIT}`, () => {
    const many = Array.from({ length: RSVP_HISTORY_LIMIT + 1 }, () => version());
    expect(rsvpHistorySchema.safeParse(many.slice(1)).success).toBe(true);
    expect(rsvpHistorySchema.safeParse(many).success).toBe(false);
  });
});

describe('режим проверки ответа', () => {
  it('гость и админка', () => {
    expect(rsvpCheckModeSchema.options).toEqual(['guest', 'admin']);
  });
});

describe('ответ семьи в «Ответах»', () => {
  it('гость несёт «+1 разрешён»: без него окно ответа не знает, где показать «+1»', () => {
    const household = {
      invitationId: guestId,
      householdId: questionId,
      householdName: 'Семья',
      status: 'RESPONDED',
      submittedAt: null,
      membersChanged: false,
      guests: [
        {
          guestId,
          firstName: 'Гость',
          lastName: null,
          isChild: false,
          attendance: null,
          plusOne: false,
          plusOneName: null,
        },
      ],
      answers: [],
    };

    expect(householdResponseSchema.safeParse(household).success).toBe(false);
    household.guests[0] = { ...household.guests[0]!, plusOneAllowed: true } as never;
    expect(householdResponseSchema.safeParse(household).success).toBe(true);
  });
});

describe('запрос ответа', () => {
  it('один и тот же для гостя и админки: пустое имя спутника — null', () => {
    const parsed = submitRsvpRequestSchema.parse({
      guests: [{ guestId, attendance: 'ACCEPTED', plusOne: true, plusOneName: '' }],
      answers: [],
    });
    expect(parsed.guests[0]?.plusOneName).toBeNull();
  });
});
