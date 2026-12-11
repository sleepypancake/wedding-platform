import {
  RSVP_HISTORY_LIMIT,
  type AnswerValue,
  type Attendance,
  type GuestResponse,
  type HouseholdResponse,
  type ResponsesOverview,
  type RsvpHistory,
  type RsvpHistoryEntry,
} from '@wedding/contracts';
import { formatAnswer, textOf } from '@/lib/responses';

// История правок ответа (ADR-03 rsvp-site): API отдаёт версии ответа целиком, а что изменилось,
// считается здесь — по соседним версиям, с подписями на основном языке свадьбы.

export interface HistoryContext {
  // нынешний состав приглашения: имена гостей
  guests: HouseholdResponse['guests'];
  // все вопросы анкеты, в том числе выключенные
  questions: ResponsesOverview['questions'];
  languages: string[];
}

export interface HistoryItem {
  id: string;
  createdAt: string;
  author: string;
  // первая из показанных версий: изменения — относительно пустого ответа
  first: boolean;
  changes: string[];
}

export const DELETED_GUEST = 'Удалённый гость';
export const DELETED_QUESTION = 'Удалённый вопрос';
const NO_ANSWER = 'нет ответа';

export function authorLabel({ source, author }: Pick<RsvpHistoryEntry, 'source' | 'author'>) {
  if (source === null) return 'До появления истории';
  if (source === 'GUEST') return 'Гость по ссылке';
  return author ?? 'Участник удалён';
}

const attendanceText = (attendance: Attendance | null) =>
  attendance === null ? NO_ANSWER : attendance === 'ACCEPTED' ? 'придёт' : 'не придёт';

const companion = (name: string | null) => (name ? `«+1»: ${name}` : '«+1»');

const sameValue = (a: AnswerValue | undefined, b: AnswerValue | undefined) =>
  JSON.stringify(a) === JSON.stringify(b);

export function diffVersions(
  previous: GuestResponse | null,
  next: GuestResponse,
  context: HistoryContext,
): string[] {
  const nameOf = (guestId: string) => {
    const guest = context.guests.find((item) => item.guestId === guestId);
    return guest ? [guest.firstName, guest.lastName].filter(Boolean).join(' ') : DELETED_GUEST;
  };
  const changes: string[] = [];

  // гости — в порядке новой версии, затем те, кого в ней уже нет
  const guestIds = [
    ...new Set([...next.guests, ...(previous?.guests ?? [])].map(({ guestId }) => guestId)),
  ];
  for (const guestId of guestIds) {
    const before = previous?.guests.find((item) => item.guestId === guestId);
    const after = next.guests.find((item) => item.guestId === guestId);
    const name = nameOf(guestId);

    if (previous === null) {
      if (after) {
        const plusOne = after.plusOne ? `, ${companion(after.plusOneName)}` : '';
        changes.push(`${name}: ${attendanceText(after.attendance)}${plusOne}`);
      }
      continue;
    }

    const wasComing = before?.attendance ?? null;
    const isComing = after?.attendance ?? null;
    if (wasComing !== isComing) {
      changes.push(`${name}: ${attendanceText(wasComing)} → ${attendanceText(isComing)}`);
    }

    const hadPlusOne = before?.plusOne ?? false;
    const hasPlusOne = after?.plusOne ?? false;
    if (hadPlusOne !== hasPlusOne) {
      changes.push(
        hasPlusOne
          ? `${name}: добавлен ${companion(after?.plusOneName ?? null)}`
          : `${name}: убран «+1»`,
      );
    } else if (hasPlusOne && (before?.plusOneName ?? null) !== (after?.plusOneName ?? null)) {
      changes.push(
        `${name}: имя спутника ${before?.plusOneName ?? 'не указано'} → ${
          after?.plusOneName ?? 'не указано'
        }`,
      );
    }
  }

  // ответы — в порядке анкеты; вопрос о госте подписывается его именем
  const order = (questionId: string) => {
    const index = context.questions.findIndex(({ id }) => id === questionId);
    return index === -1 ? context.questions.length : index;
  };
  const keyOf = ({ questionId, guestId }: { questionId: string; guestId: string | null }) =>
    `${questionId}:${guestId ?? ''}`;
  const answers = new Map<string, { questionId: string; guestId: string | null }>();
  for (const answer of [...next.answers, ...(previous?.answers ?? [])]) {
    answers.set(keyOf(answer), { questionId: answer.questionId, guestId: answer.guestId });
  }
  const sorted = [...answers.values()].sort((a, b) => order(a.questionId) - order(b.questionId));

  for (const { questionId, guestId } of sorted) {
    const find = (version: GuestResponse | null) =>
      version?.answers.find((item) => keyOf(item) === keyOf({ questionId, guestId }))?.value;
    const before = find(previous);
    const after = find(next);
    if (previous !== null && sameValue(before, after)) continue;
    if (previous === null && after === undefined) continue;

    const question = context.questions.find(({ id }) => id === questionId);
    const label = question
      ? `${textOf(question.label, context.languages)}${question.isActive ? '' : ' (вопрос выключен)'}`
      : DELETED_QUESTION;
    const who = guestId ? ` — ${nameOf(guestId)}` : '';
    const text = (value: AnswerValue | undefined) => {
      if (value === undefined) return NO_ANSWER;
      if (question) return formatAnswer(question, value, context.languages);
      return Array.isArray(value) ? value.join(', ') : String(value);
    };

    changes.push(
      previous === null
        ? `${label}${who}: ${text(after)}`
        : `${label}${who}: ${text(before)} → ${text(after)}`,
    );
  }

  return changes;
}

// Версии от новых к старым, как их отдаёт API; каждая сравнивается с предыдущей по времени
export function describeHistory(history: RsvpHistory, context: HistoryContext): HistoryItem[] {
  return history.map((entry, index) => {
    const previous = history[index + 1]?.snapshot ?? null;
    const changes = diffVersions(previous, entry.snapshot, context);
    return {
      id: entry.id,
      createdAt: entry.createdAt,
      author: authorLabel(entry),
      first: previous === null,
      changes: changes.length > 0 ? changes : ['Ответ сохранён без изменений'],
    };
  });
}

// API показывает не больше RSVP_HISTORY_LIMIT версий: более ранние скрыты
export const historyTruncated = (history: RsvpHistory) => history.length >= RSVP_HISTORY_LIMIT;
