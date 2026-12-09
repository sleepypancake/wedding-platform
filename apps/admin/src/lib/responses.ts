import type {
  AnswerValue,
  GuestQuestion,
  HouseholdResponse,
  QuestionType,
  ResponseSummary,
} from '@wedding/contracts';

// Текст на языке свадьбы: первый язык списка, у которого он есть, иначе любой имеющийся
export function textOf(text: Record<string, string>, languages: string[]): string {
  const key = languages.find((code) => text[code]) ?? Object.keys(text).find((code) => text[code]);
  return (key && text[key]) || '';
}

export const QUESTION_TYPE_NAMES: Record<QuestionType, string> = {
  TEXT: 'Короткий текст',
  TEXTAREA: 'Длинный текст',
  NUMBER: 'Число',
  BOOLEAN: 'Да / нет',
  SINGLE_CHOICE: 'Один вариант',
  MULTIPLE_CHOICE: 'Несколько вариантов',
};

export const QUESTION_SCOPE_NAMES = {
  HOUSEHOLD: 'Один ответ от семьи',
  GUEST: 'Ответ за каждого гостя',
} as const;

// Ответ в виде текста: у вариантов — их названия, а не внутренние значения
export function formatAnswer(
  question: Pick<GuestQuestion, 'type' | 'options'>,
  value: AnswerValue,
  languages: string[],
): string {
  if (typeof value === 'boolean') return value ? 'Да' : 'Нет';
  if (typeof value === 'number') return String(value);

  const optionName = (chosen: string) => {
    const option = question.options.find((item) => item.value === chosen);
    return option ? textOf(option.label, languages) || chosen : chosen;
  };

  return Array.isArray(value) ? value.map(optionName).join(', ') : optionName(value);
}

export type ResponseFilter = 'all' | 'responded' | 'pending' | 'coming' | 'declined';

export const RESPONSE_FILTERS: { value: ResponseFilter; label: string }[] = [
  { value: 'all', label: 'Все семьи' },
  { value: 'responded', label: 'Ответили' },
  { value: 'pending', label: 'Не ответили' },
  { value: 'coming', label: 'Придёт хотя бы один' },
  { value: 'declined', label: 'Никто не придёт' },
];

export function matchesFilter(household: HouseholdResponse, filter: ResponseFilter): boolean {
  const responded = household.submittedAt !== null;
  const coming = household.guests.some(({ attendance }) => attendance === 'ACCEPTED');

  switch (filter) {
    case 'all':
      return true;
    case 'responded':
      return responded;
    case 'pending':
      return !responded;
    case 'coming':
      return coming;
    case 'declined':
      return responded && !coming;
  }
}

// Сводка в виде «название — число»: одна и та же на странице и в выгрузке
export const summaryItems = (summary: ResponseSummary) =>
  [
    ['Приглашено гостей', summary.invitedGuests],
    ['Придут', summary.acceptedGuests],
    ['Не придут', summary.declinedGuests],
    ['Не ответили', summary.noResponseGuests],
    ['Придут с «+1»', summary.plusOnes],
  ] as const;
