import {
  GUEST_NAME_MAX_LENGTH,
  NUMBER_ANSWER_LIMIT,
  TEXT_ANSWER_MAX_LENGTH,
  TEXTAREA_ANSWER_MAX_LENGTH,
  type AnswerValue,
  type Attendance,
  type GuestInvitation,
  type GuestQuestion,
  type RsvpCheckMode,
  type SubmitRsvpRequest,
} from '@wedding/contracts';

// Состояние формы ответа без вёрстки (ADR-03, ADR-04). Правила совпадают с проверкой API:
// сервер всё равно проверит заново, а гость узнаёт о промахе до отправки.
// Той же формой пользуется окно ответа в админке (ADR-02 rsvp-site) — в режиме 'admin'.

// Что нужно форме от приглашения: состав, действующие вопросы и сохранённый ответ
export type FormInvitation = Pick<GuestInvitation, 'guests' | 'questions' | 'response'>;

export interface GuestDraft {
  attendance: Attendance | null;
  plusOne: boolean;
  plusOneName: string;
}

export interface FormState {
  guests: Record<string, GuestDraft>;
  // ключ — answerKey(): вопрос и, для вопросов о госте, гость
  answers: Record<string, AnswerValue | undefined>;
}

export type FormErrorCode =
  'attendance-missing' | 'answer-required' | 'answer-invalid' | 'plus-one-name-too-long';

export interface FormErrors {
  // по гостям: guestId → код
  guests: Record<string, FormErrorCode>;
  // по ответам: answerKey → код
  answers: Record<string, FormErrorCode>;
}

export const answerKey = (questionId: string, guestId: string | null = null) =>
  `${questionId}:${guestId ?? ''}`;

export function createFormState(invitation: FormInvitation): FormState {
  const guests: FormState['guests'] = {};
  for (const guest of invitation.guests) {
    const saved = invitation.response?.guests.find((item) => item.guestId === guest.id);
    guests[guest.id] = {
      attendance: saved?.attendance ?? null,
      plusOne: saved?.plusOne ?? false,
      plusOneName: saved?.plusOneName ?? '',
    };
  }

  const answers: FormState['answers'] = {};
  for (const answer of invitation.response?.answers ?? []) {
    answers[answerKey(answer.questionId, answer.guestId)] = answer.value;
  }

  return { guests, answers };
}

export function setAttendance(
  state: FormState,
  guestId: string,
  attendance: Attendance,
): FormState {
  const guest = state.guests[guestId];
  if (!guest) return state;

  return {
    ...state,
    guests: {
      ...state.guests,
      // «+1» имеет смысл только у того, кто придёт
      [guestId]: {
        ...guest,
        attendance,
        ...(attendance === 'ACCEPTED' ? {} : { plusOne: false, plusOneName: '' }),
      },
    },
  };
}

export function setPlusOne(
  state: FormState,
  guestId: string,
  plusOne: boolean,
  plusOneName?: string,
): FormState {
  const guest = state.guests[guestId];
  if (!guest) return state;

  return {
    ...state,
    guests: {
      ...state.guests,
      [guestId]: {
        ...guest,
        plusOne,
        plusOneName: plusOne ? (plusOneName ?? guest.plusOneName) : '',
      },
    },
  };
}

export function setAnswer(
  state: FormState,
  questionId: string,
  guestId: string | null,
  value: AnswerValue | undefined,
): FormState {
  return { ...state, answers: { ...state.answers, [answerKey(questionId, guestId)]: value } };
}

// Пустое значение — ответа нет
const isBlank = (value: AnswerValue | undefined) =>
  value === undefined ||
  (typeof value === 'string' && value.trim() === '') ||
  (Array.isArray(value) && value.length === 0);

function isValidValue(question: GuestQuestion, value: AnswerValue): boolean {
  switch (question.type) {
    case 'TEXT':
      return typeof value === 'string' && value.trim().length <= TEXT_ANSWER_MAX_LENGTH;
    case 'TEXTAREA':
      return typeof value === 'string' && value.trim().length <= TEXTAREA_ANSWER_MAX_LENGTH;
    case 'NUMBER':
      return (
        typeof value === 'number' &&
        Number.isFinite(value) &&
        Math.abs(value) <= NUMBER_ANSWER_LIMIT
      );
    case 'BOOLEAN':
      return typeof value === 'boolean';
    case 'SINGLE_CHOICE':
      return typeof value === 'string' && question.options.some((option) => option.value === value);
    case 'MULTIPLE_CHOICE': {
      const known = new Set(question.options.map((option) => option.value));
      return (
        Array.isArray(value) &&
        new Set(value).size === value.length &&
        value.every((item) => known.has(item))
      );
    }
  }
}

// Вопросы, которые относятся к форме при текущих ответах: о семье — всегда,
// о госте — только тем, кто придёт
export function targetsOf(
  question: GuestQuestion,
  invitation: FormInvitation,
  state: FormState,
): (string | null)[] {
  if (question.scope === 'HOUSEHOLD') return [null];
  return invitation.guests
    .filter(({ id }) => state.guests[id]?.attendance === 'ACCEPTED')
    .map(({ id }) => id);
}

// Режим 'admin': обязательные вопросы не требуются (по телефону гость мог ответить не на всё),
// остальные правила те же, что у гостя
export function validateForm(
  invitation: FormInvitation,
  state: FormState,
  { mode = 'guest' }: { mode?: RsvpCheckMode } = {},
): FormErrors & { valid: boolean } {
  const errors: FormErrors = { guests: {}, answers: {} };

  for (const guest of invitation.guests) {
    const draft = state.guests[guest.id];
    if (!draft?.attendance) errors.guests[guest.id] = 'attendance-missing';
    else if (draft.plusOne && draft.plusOneName.trim().length > GUEST_NAME_MAX_LENGTH) {
      errors.guests[guest.id] = 'plus-one-name-too-long';
    }
  }

  for (const question of invitation.questions) {
    for (const target of targetsOf(question, invitation, state)) {
      const key = answerKey(question.id, target);
      const value = state.answers[key];
      if (isBlank(value)) {
        if (question.isRequired && mode === 'guest') errors.answers[key] = 'answer-required';
      } else if (value !== undefined && !isValidValue(question, value)) {
        errors.answers[key] = 'answer-invalid';
      }
    }
  }

  return {
    ...errors,
    valid: Object.keys(errors.guests).length === 0 && Object.keys(errors.answers).length === 0,
  };
}

// Тело запроса: ответы тех, кто не придёт, и пустые ответы не отправляются
export function toRequest(invitation: FormInvitation, state: FormState): SubmitRsvpRequest {
  const guests: SubmitRsvpRequest['guests'] = [];
  for (const guest of invitation.guests) {
    const draft = state.guests[guest.id];
    if (!draft?.attendance) continue;
    const plusOne = draft.attendance === 'ACCEPTED' && guest.plusOneAllowed && draft.plusOne;
    guests.push({
      guestId: guest.id,
      attendance: draft.attendance,
      plusOne,
      plusOneName: plusOne ? draft.plusOneName.trim() || null : null,
    });
  }

  const answers: SubmitRsvpRequest['answers'] = [];
  for (const question of invitation.questions) {
    for (const target of targetsOf(question, invitation, state)) {
      const value = state.answers[answerKey(question.id, target)];
      if (value === undefined || isBlank(value)) continue;
      answers.push({
        questionId: question.id,
        guestId: target,
        value: typeof value === 'string' ? value.trim() : value,
      });
    }
  }

  return { guests, answers };
}
