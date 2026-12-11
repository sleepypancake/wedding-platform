import type { HouseholdResponse, ResponsesOverview } from '@wedding/contracts';
import { describe, expect, it } from 'vitest';
import { activeQuestions, deadlinePassed, toFormInvitation } from '@/lib/rsvp-form';

const ANNA = '11111111-1111-4111-8111-111111111111';
const Q_FOOD = '33333333-3333-4333-8333-333333333333';
const Q_OLD = '55555555-5555-4555-8555-555555555555';

const questions: ResponsesOverview['questions'] = [
  {
    id: Q_FOOD,
    type: 'TEXT',
    scope: 'GUEST',
    label: { ru: 'Что вы едите?' },
    isRequired: true,
    isActive: true,
    options: [],
  },
  {
    id: Q_OLD,
    type: 'BOOLEAN',
    scope: 'HOUSEHOLD',
    label: { ru: 'Нужен трансфер' },
    isRequired: false,
    isActive: false,
    options: [],
  },
];

const household = (over: Partial<HouseholdResponse> = {}): HouseholdResponse => ({
  invitationId: '77777777-7777-4777-8777-777777777777',
  householdId: '88888888-8888-4888-8888-888888888888',
  householdName: 'Анна Смирнова',
  status: 'RESPONDED',
  submittedAt: '2026-12-09T10:00:00.000Z',
  membersChanged: false,
  guests: [
    {
      guestId: ANNA,
      firstName: 'Анна',
      lastName: 'Смирнова',
      isChild: false,
      attendance: 'ACCEPTED',
      plusOneAllowed: true,
      plusOne: true,
      plusOneName: 'Олег',
    },
  ],
  answers: [
    { questionId: Q_FOOD, guestId: ANNA, value: 'Рыба' },
    { questionId: Q_OLD, guestId: null, value: true },
  ],
  ...over,
});

describe('toFormInvitation', () => {
  it('гости с разрешением «+1», только действующие вопросы и сохранённый ответ', () => {
    const invitation = toFormInvitation(household(), questions);

    expect(invitation.guests).toEqual([
      { id: ANNA, firstName: 'Анна', lastName: 'Смирнова', isChild: false, plusOneAllowed: true },
    ]);
    expect(invitation.questions.map(({ id }) => id)).toEqual([Q_FOOD]);
    expect(invitation.questions[0]).not.toHaveProperty('isActive');
    expect(invitation.response).toEqual({
      submittedAt: '2026-12-09T10:00:00.000Z',
      guests: [{ guestId: ANNA, attendance: 'ACCEPTED', plusOne: true, plusOneName: 'Олег' }],
      // ответ на выключенный вопрос в форму не попадает: его не примет API
      answers: [{ questionId: Q_FOOD, guestId: ANNA, value: 'Рыба' }],
    });
  });

  it('семья без ответа — форма пустая; не ответившие гости в ответ не попадают', () => {
    const guests = household().guests.map((guest) => ({ ...guest, attendance: null }));

    expect(toFormInvitation(household({ submittedAt: null }), questions).response).toBeNull();
    expect(toFormInvitation(household({ guests }), questions).response?.guests).toEqual([]);
  });

  it('activeQuestions отбрасывает выключенные', () => {
    expect(activeQuestions(questions)).toHaveLength(1);
  });
});

describe('deadlinePassed', () => {
  const now = new Date('2026-12-11T12:00:00.000Z');

  it.each([
    [null, false],
    ['2026-12-12T00:00:00.000Z', false],
    ['2026-12-11T12:00:00.000Z', true],
    ['2026-12-01T00:00:00.000Z', true],
  ])('срок %s → %s', (deadline, expected) => {
    expect(deadlinePassed(deadline, now)).toBe(expected);
  });
});
