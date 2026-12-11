import { describe, expect, it } from 'vitest';
import {
  checkSubmission,
  type InviteeRule,
  type QuestionRule,
} from '../src/modules/rsvp/rsvp-validation.js';

const IVAN = '00000000-0000-4000-8000-000000000001';
const MASHA = '00000000-0000-4000-8000-000000000002';
const MENU = '00000000-0000-4000-8000-0000000000a1';
const FLAG = '00000000-0000-4000-8000-0000000000a2';

const invitees: InviteeRule[] = [
  { id: IVAN, plusOneAllowed: true },
  { id: MASHA, plusOneAllowed: false },
];

const questions: QuestionRule[] = [
  {
    id: MENU,
    type: 'SINGLE_CHOICE',
    scope: 'GUEST',
    isRequired: true,
    options: [{ value: 'fish', label: { ru: 'Рыба' } }],
  },
  { id: FLAG, type: 'BOOLEAN', scope: 'HOUSEHOLD', isRequired: true, options: [] },
];

const bothAccept = {
  guests: [
    { guestId: IVAN, attendance: 'ACCEPTED' as const },
    { guestId: MASHA, attendance: 'ACCEPTED' as const },
  ],
  answers: [],
};

describe('checkSubmission: режим проверки', () => {
  it('гость: без обязательных ответов ответ не принимается', () => {
    const result = checkSubmission(bothAccept, invitees, questions);

    expect(result).toEqual({ ok: false, problems: ['Ответьте на все обязательные вопросы'] });
  });

  it('админка: обязательные вопросы не требуются', () => {
    const result = checkSubmission(bothAccept, invitees, questions, 'admin');

    expect(result.ok).toBe(true);
  });

  it('админка: остальные правила те же — ответ за каждого, «+1» только у разрешённых', () => {
    const missing = checkSubmission(
      { guests: [{ guestId: IVAN, attendance: 'DECLINED' }], answers: [] },
      invitees,
      questions,
      'admin',
    );
    expect(missing).toMatchObject({
      ok: false,
      problems: ['Нужен ответ за каждого приглашённого'],
    });

    const plusOne = checkSubmission(
      {
        guests: [
          { guestId: IVAN, attendance: 'DECLINED' },
          { guestId: MASHA, attendance: 'ACCEPTED', plusOne: true },
        ],
        answers: [],
      },
      invitees,
      questions,
      'admin',
    );
    expect(plusOne.ok).toBe(false);
  });

  it('админка: негодный вариант и вопрос о не пришедшем госте — ошибки', () => {
    const result = checkSubmission(
      {
        guests: [
          { guestId: IVAN, attendance: 'ACCEPTED' },
          { guestId: MASHA, attendance: 'DECLINED' },
        ],
        answers: [
          { questionId: MENU, guestId: IVAN, value: 'soup' },
          { questionId: MENU, guestId: MASHA, value: 'fish' },
        ],
      },
      invitees,
      questions,
      'admin',
    );

    expect(result).toEqual({
      ok: false,
      problems: ['Ответ не подходит к вопросу', 'Вопрос о госте задаётся только тем, кто придёт'],
    });
  });
});
