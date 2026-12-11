import type { GuestQuestion, HouseholdResponse, ResponsesOverview } from '@wedding/contracts';
import type { FormErrorCode, FormInvitation } from '@wedding/site-kit';

// Окно «Ответить за гостей» (ADR-02 rsvp-site): та же форма, что у гостя на сайте
// (@wedding/site-kit), собранная из данных раздела «Ответы».

// Действующие вопросы анкеты — только на них принимаются ответы
export const activeQuestions = (questions: ResponsesOverview['questions']): GuestQuestion[] =>
  questions
    .filter(({ isActive }) => isActive)
    .map(({ id, type, scope, label, isRequired, options }) => ({
      id,
      type,
      scope,
      label,
      isRequired,
      options,
    }));

export function toFormInvitation(
  household: HouseholdResponse,
  questions: ResponsesOverview['questions'],
): FormInvitation {
  const active = activeQuestions(questions);
  const activeIds = new Set(active.map(({ id }) => id));

  return {
    guests: household.guests.map((guest) => ({
      id: guest.guestId,
      firstName: guest.firstName,
      lastName: guest.lastName,
      isChild: guest.isChild,
      plusOneAllowed: guest.plusOneAllowed,
    })),
    questions: active,
    response:
      household.submittedAt === null
        ? null
        : {
            submittedAt: household.submittedAt,
            guests: household.guests.flatMap((guest) =>
              guest.attendance === null
                ? []
                : [
                    {
                      guestId: guest.guestId,
                      attendance: guest.attendance,
                      plusOne: guest.plusOne,
                      plusOneName: guest.plusOneName,
                    },
                  ],
            ),
            // ответы на выключенные вопросы форма не показывает: их не примет и API
            answers: household.answers.filter(({ questionId }) => activeIds.has(questionId)),
          },
  };
}

// Срок ответа гостей прошёл; участники свадьбы отвечают и после него
export const deadlinePassed = (rsvpDeadline: string | null, now = new Date()) =>
  rsvpDeadline !== null && new Date(rsvpDeadline).getTime() <= now.getTime();

export const FORM_ERROR_TEXT: Record<FormErrorCode, string> = {
  'attendance-missing': 'Отметьте, придёт ли гость',
  'answer-required': 'Нужен ответ',
  'answer-invalid': 'Проверьте ответ',
  'plus-one-name-too-long': 'Слишком длинное имя',
};

// Что значат ошибки API именно для ответа за гостей
export const SUBMIT_ERRORS: Record<number, string> = {
  400: 'Ответ не принят: состав семьи или вопросы могли измениться. Обновите страницу',
  404: 'Приглашение не найдено. Обновите страницу',
  // 409 — приглашение отозвано, его состав изменился или ответ уже сохраняется
  409: 'Ответ не сохранён: приглашение отозвано или изменилось. Обновите страницу',
};
