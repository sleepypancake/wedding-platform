import type { GuestInvitation, GuestQuestion } from '@wedding/contracts';
import { describe, expect, it } from 'vitest';
import {
  answerKey,
  createFormState,
  setAnswer,
  setAttendance,
  setPlusOne,
  toRequest,
  validateForm,
} from './form.js';

const IVAN = '00000000-0000-4000-8000-000000000001';
const MASHA = '00000000-0000-4000-8000-000000000002';
const MENU = '00000000-0000-4000-8000-0000000000a1';
const SONG = '00000000-0000-4000-8000-0000000000a2';
const ALLERGY = '00000000-0000-4000-8000-0000000000a3';
const AGE = '00000000-0000-4000-8000-0000000000a4';
const FLAG = '00000000-0000-4000-8000-0000000000a5';

const question = (fields: Partial<GuestQuestion> & Pick<GuestQuestion, 'id'>): GuestQuestion => ({
  type: 'TEXT',
  scope: 'HOUSEHOLD',
  label: { ru: 'Вопрос' },
  isRequired: false,
  options: [],
  ...fields,
});

const invitation = (overrides: Partial<GuestInvitation> = {}): GuestInvitation => ({
  weddingName: 'Test',
  householdName: 'Ивановы',
  guests: [
    { id: IVAN, firstName: 'Иван', lastName: null, isChild: false, plusOneAllowed: true },
    { id: MASHA, firstName: 'Маша', lastName: null, isChild: true, plusOneAllowed: false },
  ],
  questions: [
    question({
      id: MENU,
      type: 'SINGLE_CHOICE',
      scope: 'GUEST',
      isRequired: true,
      options: [
        { value: 'fish', label: { ru: 'Рыба' } },
        { value: 'meat', label: { ru: 'Мясо' } },
      ],
    }),
    question({ id: SONG }),
    question({
      id: ALLERGY,
      type: 'MULTIPLE_CHOICE',
      options: [
        { value: 'nuts', label: { ru: 'Орехи' } },
        { value: 'milk', label: { ru: 'Молоко' } },
      ],
    }),
    question({ id: AGE, type: 'NUMBER', scope: 'GUEST' }),
    question({ id: FLAG, type: 'BOOLEAN', isRequired: true }),
  ],
  languages: ['ru', 'en'],
  rsvpDeadline: null,
  closed: false,
  response: null,
  ...overrides,
});

describe('createFormState', () => {
  it('новая форма пуста', () => {
    const state = createFormState(invitation());

    expect(state.guests[IVAN]).toEqual({ attendance: null, plusOne: false, plusOneName: '' });
    expect(state.answers).toEqual({});
  });

  it('форма заполняется прежним ответом', () => {
    const state = createFormState(
      invitation({
        response: {
          submittedAt: '2026-12-01T00:00:00.000Z',
          guests: [
            { guestId: IVAN, attendance: 'ACCEPTED', plusOne: true, plusOneName: 'Анна' },
            { guestId: MASHA, attendance: 'DECLINED', plusOne: false, plusOneName: null },
          ],
          answers: [
            { questionId: MENU, guestId: IVAN, value: 'fish' },
            { questionId: SONG, guestId: null, value: 'Скрипка' },
          ],
        },
      }),
    );

    expect(state.guests[IVAN]).toEqual({
      attendance: 'ACCEPTED',
      plusOne: true,
      plusOneName: 'Анна',
    });
    expect(state.guests[MASHA]?.attendance).toBe('DECLINED');
    expect(state.answers[answerKey(MENU, IVAN)]).toBe('fish');
    expect(state.answers[answerKey(SONG)]).toBe('Скрипка');
  });
});

describe('состояние формы', () => {
  it('отказ снимает «+1» гостя', () => {
    let state = setAttendance(createFormState(invitation()), IVAN, 'ACCEPTED');
    state = setPlusOne(state, IVAN, true, 'Анна');
    expect(state.guests[IVAN]).toMatchObject({ plusOne: true, plusOneName: 'Анна' });

    state = setAttendance(state, IVAN, 'DECLINED');

    expect(state.guests[IVAN]).toEqual({ attendance: 'DECLINED', plusOne: false, plusOneName: '' });
  });

  it('снятое «+1» забывает имя спутника', () => {
    let state = setAttendance(createFormState(invitation()), IVAN, 'ACCEPTED');
    state = setPlusOne(setPlusOne(state, IVAN, true, 'Анна'), IVAN, false);

    expect(state.guests[IVAN]?.plusOneName).toBe('');
  });

  it('неизвестный гость состояние не меняет', () => {
    const state = createFormState(invitation());

    expect(setAttendance(state, 'unknown', 'ACCEPTED')).toBe(state);
    expect(setPlusOne(state, 'unknown', true)).toBe(state);
  });

  it('прежнее состояние не изменяется', () => {
    const state = createFormState(invitation());
    setAnswer(state, SONG, null, 'x');
    setAttendance(state, IVAN, 'ACCEPTED');

    expect(state.answers).toEqual({});
    expect(state.guests[IVAN]?.attendance).toBeNull();
  });
});

describe('validateForm', () => {
  const answered = () => {
    let state = createFormState(invitation());
    state = setAttendance(state, IVAN, 'ACCEPTED');
    state = setAttendance(state, MASHA, 'ACCEPTED');
    state = setAnswer(state, MENU, IVAN, 'fish');
    state = setAnswer(state, MENU, MASHA, 'meat');
    return setAnswer(state, FLAG, null, false);
  };

  it('пустая форма: нет ответа за гостей и на обязательный вопрос о семье', () => {
    const result = validateForm(invitation(), createFormState(invitation()));

    expect(result.valid).toBe(false);
    expect(result.guests).toEqual({ [IVAN]: 'attendance-missing', [MASHA]: 'attendance-missing' });
    // вопрос о госте пока никому не задан
    expect(result.answers).toEqual({ [answerKey(FLAG)]: 'answer-required' });
  });

  it('заполненная форма проходит; false в «да/нет» — это ответ', () => {
    expect(validateForm(invitation(), answered()).valid).toBe(true);
  });

  it('обязательный вопрос о госте задаётся каждому, кто придёт', () => {
    const result = validateForm(invitation(), setAnswer(answered(), MENU, MASHA, undefined));

    expect(result.valid).toBe(false);
    expect(result.answers).toEqual({ [answerKey(MENU, MASHA)]: 'answer-required' });
  });

  it('тому, кто не придёт, вопросы о госте не нужны', () => {
    let state = setAttendance(answered(), MASHA, 'DECLINED');
    state = setAnswer(state, MENU, MASHA, undefined);

    expect(validateForm(invitation(), state).valid).toBe(true);
  });

  it.each([
    ['пустая строка', ''],
    ['пробелы', '   '],
    ['пустой список', []],
  ])('обязательный вопрос: %s — не ответ', (_case, value) => {
    const state = setAnswer(answered(), FLAG, null, value as never);

    expect(validateForm(invitation(), state).answers[answerKey(FLAG)]).toBe('answer-required');
  });

  it.each([
    ['вариант, которого нет', MENU, IVAN, 'soup'],
    ['число в вопросе с одним вариантом', MENU, IVAN, 5],
    ['текст вместо списка', ALLERGY, null, 'nuts'],
    ['повтор варианта', ALLERGY, null, ['nuts', 'nuts']],
    ['неизвестный вариант в списке', ALLERGY, null, ['nuts', 'fish']],
    ['текст вместо числа', AGE, IVAN, 'тридцать'],
    ['бесконечное число', AGE, IVAN, Number.POSITIVE_INFINITY],
    ['слишком большое число', AGE, IVAN, 1e12],
    ['число вместо текста', SONG, null, 5],
    ['слишком длинный текст', SONG, null, 'а'.repeat(501)],
  ])('%s — ошибка значения', (_case, questionId, guestId, value) => {
    const state = setAnswer(answered(), questionId, guestId, value as never);

    expect(validateForm(invitation(), state).answers[answerKey(questionId, guestId)]).toBe(
      'answer-invalid',
    );
  });

  it('необязательный вопрос можно оставить пустым', () => {
    const state = setAnswer(answered(), SONG, null, '');

    expect(validateForm(invitation(), state).valid).toBe(true);
  });

  describe('режим админки', () => {
    it('обязательные вопросы не требуются, ответ за каждого гостя — требуется', () => {
      let state = createFormState(invitation());
      const empty = validateForm(invitation(), state, { mode: 'admin' });
      expect(empty.answers).toEqual({});
      expect(empty.guests).toEqual({ [IVAN]: 'attendance-missing', [MASHA]: 'attendance-missing' });

      state = setAttendance(state, IVAN, 'ACCEPTED');
      state = setAttendance(state, MASHA, 'DECLINED');
      expect(validateForm(invitation(), state, { mode: 'admin' }).valid).toBe(true);
      expect(validateForm(invitation(), state).valid).toBe(false);
    });

    it('негодное значение — ошибка, как у гостя', () => {
      const state = setAnswer(answered(), MENU, IVAN, 'soup');

      expect(
        validateForm(invitation(), state, { mode: 'admin' }).answers[answerKey(MENU, IVAN)],
      ).toBe('answer-invalid');
    });

    it('хватает состава, вопросов и ответа: остальное от приглашения не нужно', () => {
      const { guests, questions, response } = invitation();
      const state = setAttendance(
        setAttendance(createFormState({ guests, questions, response }), IVAN, 'DECLINED'),
        MASHA,
        'DECLINED',
      );

      expect(validateForm({ guests, questions, response }, state, { mode: 'admin' }).valid).toBe(
        true,
      );
      expect(toRequest({ guests, questions, response }, state).guests).toHaveLength(2);
    });
  });

  it('слишком длинное имя спутника — ошибка', () => {
    let state = setPlusOne(answered(), IVAN, true, 'а'.repeat(101));

    expect(validateForm(invitation(), state).guests[IVAN]).toBe('plus-one-name-too-long');
    state = setPlusOne(state, IVAN, true, 'Анна');
    expect(validateForm(invitation(), state).valid).toBe(true);
  });
});

describe('toRequest', () => {
  it('собирает тело запроса: «+1» только у разрешённых, отказавшие без вопросов о госте', () => {
    let state = createFormState(invitation());
    state = setAttendance(state, IVAN, 'ACCEPTED');
    state = setPlusOne(state, IVAN, true, '  Анна ');
    state = setAttendance(state, MASHA, 'DECLINED');
    state = setAnswer(state, MENU, IVAN, 'fish');
    // ответ за отказавшую остался от прежних правок и не уходит
    state = setAnswer(state, MENU, MASHA, 'meat');
    state = setAnswer(state, FLAG, null, true);
    state = setAnswer(state, SONG, null, '  ');
    state = setAnswer(state, ALLERGY, null, ['nuts']);

    expect(toRequest(invitation(), state)).toEqual({
      guests: [
        { guestId: IVAN, attendance: 'ACCEPTED', plusOne: true, plusOneName: 'Анна' },
        { guestId: MASHA, attendance: 'DECLINED', plusOne: false, plusOneName: null },
      ],
      answers: [
        { questionId: MENU, guestId: IVAN, value: 'fish' },
        { questionId: ALLERGY, guestId: null, value: ['nuts'] },
        { questionId: FLAG, guestId: null, value: true },
      ],
    });
  });

  it('«+1» не уходит, если гостю он не разрешён', () => {
    let state = setAttendance(createFormState(invitation()), MASHA, 'ACCEPTED');
    state = setPlusOne(state, MASHA, true, 'Тайный спутник');

    const request = toRequest(invitation(), state);

    expect(request.guests).toEqual([
      { guestId: MASHA, attendance: 'ACCEPTED', plusOne: false, plusOneName: null },
    ]);
  });

  it('«+1» без имени уходит без имени', () => {
    const state = setPlusOne(
      setAttendance(createFormState(invitation()), IVAN, 'ACCEPTED'),
      IVAN,
      true,
    );

    expect(toRequest(invitation(), state).guests[0]).toMatchObject({
      plusOne: true,
      plusOneName: null,
    });
  });

  it('неотвеченные гости в запрос не попадают', () => {
    expect(toRequest(invitation(), createFormState(invitation()))).toEqual({
      guests: [],
      answers: [],
    });
  });

  it('прежний ответ после загрузки формы уходит без изменений', () => {
    const loaded = invitation({
      questions: [question({ id: SONG })],
      response: {
        submittedAt: '2026-12-01T00:00:00.000Z',
        guests: [
          { guestId: IVAN, attendance: 'ACCEPTED', plusOne: false, plusOneName: null },
          { guestId: MASHA, attendance: 'DECLINED', plusOne: false, plusOneName: null },
        ],
        answers: [{ questionId: SONG, guestId: null, value: 'Скрипка' }],
      },
    });

    const request = toRequest(loaded, createFormState(loaded));

    expect(validateForm(loaded, createFormState(loaded)).valid).toBe(true);
    expect(request.answers).toEqual([{ questionId: SONG, guestId: null, value: 'Скрипка' }]);
  });
});
