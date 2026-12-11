import {
  NUMBER_ANSWER_LIMIT,
  TEXT_ANSWER_MAX_LENGTH,
  TEXTAREA_ANSWER_MAX_LENGTH,
  type AnswerValue,
  type Attendance,
  type QuestionOption,
  type QuestionScope,
  type QuestionType,
  type RsvpCheckMode,
  type SubmitRsvpRequest,
} from '@wedding/contracts';

export interface InviteeRule {
  id: string;
  plusOneAllowed: boolean;
}

export interface QuestionRule {
  id: string;
  type: QuestionType;
  scope: QuestionScope;
  isRequired: boolean;
  options: QuestionOption[];
}

export interface CheckedRsvp {
  guests: {
    guestId: string;
    attendance: Attendance;
    plusOne: boolean;
    plusOneName: string | null;
  }[];
  answers: { questionId: string; guestId: string | null; value: AnswerValue }[];
}

export type RsvpCheck = { ok: true; value: CheckedRsvp } | { ok: false; problems: string[] };

// Значение ответа по типу вопроса (ADR-04). undefined — гость ответ не дал.
function checkValue(question: QuestionRule, value: AnswerValue): AnswerValue | undefined | null {
  switch (question.type) {
    case 'TEXT':
    case 'TEXTAREA': {
      if (typeof value !== 'string') return null;
      const max = question.type === 'TEXT' ? TEXT_ANSWER_MAX_LENGTH : TEXTAREA_ANSWER_MAX_LENGTH;
      if (value.length > max) return null;
      return value === '' ? undefined : value;
    }
    case 'NUMBER':
      return typeof value === 'number' && Math.abs(value) <= NUMBER_ANSWER_LIMIT ? value : null;
    case 'BOOLEAN':
      return typeof value === 'boolean' ? value : null;
    case 'SINGLE_CHOICE':
      return typeof value === 'string' && question.options.some((option) => option.value === value)
        ? value
        : null;
    case 'MULTIPLE_CHOICE': {
      if (!Array.isArray(value)) return null;
      const known = new Set(question.options.map((option) => option.value));
      const unique = new Set(value);
      if (unique.size !== value.length || value.some((item) => !known.has(item))) return null;
      return value.length === 0 ? undefined : value;
    }
  }
}

// Отправка проверяется целиком (ADR-03): ответы за всех приглашённых, обязательные вопросы,
// тип и варианты, «+1» только у разрешённых. Вопросы — только действующие.
// Режим 'admin' (ADR-02 rsvp-site): участник свадьбы вносит ответ за гостей — обязательные
// вопросы не требуются, остальные правила те же. Форма сайта и админки — site-kit validateForm.
export function checkSubmission(
  request: SubmitRsvpRequest,
  invitees: InviteeRule[],
  questions: QuestionRule[],
  mode: RsvpCheckMode = 'guest',
): RsvpCheck {
  const problems: string[] = [];
  const inviteeById = new Map(invitees.map((invitee) => [invitee.id, invitee]));

  const guests: CheckedRsvp['guests'] = [];
  const seenGuests = new Set<string>();
  for (const item of request.guests) {
    const invitee = inviteeById.get(item.guestId);
    if (!invitee) {
      problems.push('Ответ дан за гостя, которого нет в приглашении');
      continue;
    }
    if (seenGuests.has(item.guestId)) {
      problems.push('Ответ за одного гостя указан дважды');
      continue;
    }
    seenGuests.add(item.guestId);

    const plusOne = item.plusOne === true;
    const plusOneName = item.plusOneName ?? null;
    if (plusOne && (!invitee.plusOneAllowed || item.attendance !== 'ACCEPTED')) {
      problems.push('«+1» возможен только у гостя, который придёт и которому он разрешён');
    }
    if (plusOneName !== null && !plusOne) problems.push('Имя спутника указано без «+1»');
    guests.push({ guestId: item.guestId, attendance: item.attendance, plusOne, plusOneName });
  }
  if (invitees.some(({ id }) => !seenGuests.has(id))) {
    problems.push('Нужен ответ за каждого приглашённого');
  }

  const accepted = new Set(
    guests.filter(({ attendance }) => attendance === 'ACCEPTED').map(({ guestId }) => guestId),
  );
  const questionById = new Map(questions.map((question) => [question.id, question]));
  const answers: CheckedRsvp['answers'] = [];
  const answered = new Set<string>();

  for (const item of request.answers) {
    const question = questionById.get(item.questionId);
    if (!question) {
      problems.push('Ответ дан на вопрос, которого нет в анкете');
      continue;
    }
    const guestId = item.guestId ?? null;
    if (question.scope === 'HOUSEHOLD' && guestId !== null) {
      problems.push('Вопрос о семье не привязывается к гостю');
      continue;
    }
    if (question.scope === 'GUEST' && (guestId === null || !accepted.has(guestId))) {
      problems.push('Вопрос о госте задаётся только тем, кто придёт');
      continue;
    }
    const key = `${question.id}:${guestId ?? ''}`;
    if (answered.has(key)) {
      problems.push('На вопрос ответ указан дважды');
      continue;
    }
    answered.add(key);

    const value = checkValue(question, item.value);
    if (value === null) problems.push('Ответ не подходит к вопросу');
    else if (value !== undefined) answers.push({ questionId: question.id, guestId, value });
  }

  // пустой ответ на необязательный вопрос равносилен отсутствию; на обязательный — нет
  const given = new Set(answers.map(({ questionId, guestId }) => `${questionId}:${guestId ?? ''}`));
  for (const question of questions) {
    if (!question.isRequired || mode === 'admin') continue;
    const targets = question.scope === 'HOUSEHOLD' ? [''] : [...accepted];
    if (targets.some((target) => !given.has(`${question.id}:${target}`))) {
      problems.push('Ответьте на все обязательные вопросы');
      break;
    }
  }

  return problems.length > 0
    ? { ok: false, problems: [...new Set(problems)] }
    : { ok: true, value: { guests, answers } };
}
