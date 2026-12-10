// Обратный отсчёт до свадьбы в календарных днях её часового пояса (ADR-03 плана admin-design):
// «сегодня» и «завтра» — по стенным часам места праздника, а не браузера.

const DAY_MS = 24 * 60 * 60 * 1000;

// календарный день момента в поясе как полночь UTC — разность таких дней кратна суткам
function dayStart(instant: number, timeZone: string): number {
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);
  return Date.parse(`${day}T00:00:00Z`);
}

// null — дата в прошлом или пояс неизвестен браузеру
export function daysUntil(eventIso: string, timeZone: string, now = Date.now()): number | null {
  const event = Date.parse(eventIso);
  if (Number.isNaN(event)) return null;
  try {
    const days = Math.round((dayStart(event, timeZone) - dayStart(now, timeZone)) / DAY_MS);
    return days >= 0 ? days : null;
  } catch {
    return null;
  }
}

const DAY_FORMS: Record<Intl.LDMLPluralRule, string> = {
  zero: 'дней',
  one: 'день',
  two: 'дня',
  few: 'дня',
  many: 'дней',
  other: 'дня',
};
const plural = new Intl.PluralRules('ru-RU');

// Текст отсчёта; после дня свадьбы строки нет
export function countdownText(eventIso: string, timeZone: string, now = Date.now()): string | null {
  const days = daysUntil(eventIso, timeZone, now);
  if (days === null) return null;
  if (days === 0) return 'Свадьба сегодня';
  if (days === 1) return 'Свадьба завтра';
  return `До свадьбы ${days} ${DAY_FORMS[plural.select(days)]}`;
}

// пояс, неизвестный браузеру (например, новый пояс в старом браузере), не роняет страницу:
// дата показывается по часам браузера
export function formatDate(iso: string, timeZone?: string): string {
  const date = new Date(iso);
  try {
    return new Intl.DateTimeFormat('ru-RU', { timeZone, dateStyle: 'long' }).format(date);
  } catch {
    return new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long' }).format(date);
  }
}
