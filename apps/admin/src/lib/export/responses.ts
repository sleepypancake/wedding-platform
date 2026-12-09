import type { ResponsesOverview } from '@wedding/contracts';
import { formatDateTime } from '@/lib/event-date';
import { INVITATION_STATUS_NAMES } from '@/lib/invitations';
import { formatAnswer, summaryItems, textOf } from '@/lib/responses';
import { buildCsv, buildXlsx, type Cells, type FileFormat } from '@/lib/table-file';

// Выгрузка ответов (ADR-04): строка на каждого гостя из действующих приглашений и по колонке
// на каждый вопрос анкеты. Ссылок и токенов приглашений здесь нет.

const YES = 'да';

export function responseRows(
  { households, questions }: ResponsesOverview,
  languages: string[],
): Cells {
  // выключенный вопрос выгружается, только если на него есть ответы
  const answered = new Set(households.flatMap(({ answers }) => answers.map((a) => a.questionId)));
  const shown = questions.filter(({ id, isActive }) => isActive || answered.has(id));

  const header = [
    'Семья',
    'Гость',
    'Ребёнок',
    'Ответ',
    '+1',
    'Имя спутника',
    'Состояние приглашения',
    'Дата ответа',
    ...shown.map(
      (question) =>
        `${textOf(question.label, languages)}${question.scope === 'HOUSEHOLD' ? ' (семья)' : ''}${
          question.isActive ? '' : ' (вопрос выключен)'
        }`,
    ),
  ];

  const rows = households.flatMap((household) =>
    household.guests.map((guest) => {
      const answerTo = (questionId: string, family: boolean) =>
        household.answers.find(
          (answer) =>
            answer.questionId === questionId &&
            (family ? answer.guestId === null : answer.guestId === guest.guestId),
        );

      return [
        household.householdName,
        [guest.firstName, guest.lastName].filter(Boolean).join(' '),
        guest.isChild ? YES : '',
        guest.attendance === null
          ? 'не ответил'
          : guest.attendance === 'ACCEPTED'
            ? 'придёт'
            : 'не придёт',
        guest.plusOne ? YES : '',
        guest.plusOneName ?? '',
        INVITATION_STATUS_NAMES[household.status],
        household.submittedAt ? formatDateTime(household.submittedAt) : '',
        ...shown.map((question) => {
          const answer = answerTo(question.id, question.scope === 'HOUSEHOLD');
          return answer ? formatAnswer(question, answer.value, languages) : '';
        }),
      ];
    }),
  );

  return [header, ...rows];
}

// Второй лист XLSX: те же числа, что на странице «Ответы»
export function summaryRows({ summary }: Pick<ResponsesOverview, 'summary'>): Cells {
  return [
    ['Показатель', 'Значение'],
    ...summaryItems(summary).map(([label, value]) => [label, String(value)]),
  ];
}

export function buildResponsesFile(
  overview: ResponsesOverview,
  languages: string[],
  format: FileFormat,
): Promise<Blob> | Blob {
  const rows = responseRows(overview, languages);

  return format === 'csv'
    ? buildCsv(rows)
    : buildXlsx([
        { name: 'Ответы', rows },
        { name: 'Сводка', rows: summaryRows(overview), widths: [28, 12] },
      ]);
}
