// Дата свадьбы вводится и показывается в часовом поясе свадьбы, а не браузера.
// В API уходит момент времени (ISO), в поле ввода — «стенные часы» YYYY-MM-DDTHH:mm.

const DAY_MS = 24 * 60 * 60 * 1000;

function wallTime(instant: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? '';

  return `${part('year').padStart(4, '0')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`;
}

const asUtc = (wall: string) => Date.parse(`${wall}:00Z`);

// смещение пояса в этот момент, с точностью до минуты
const offsetAt = (instant: number, timeZone: string) =>
  asUtc(wallTime(instant, timeZone)) - Math.floor(instant / 60_000) * 60_000;

export function instantToWallTime(iso: string, timeZone: string): string {
  return wallTime(Date.parse(iso), timeZone);
}

// null — не дата. При переводе часов: повторившееся время берётся раньшим,
// пропущенное сдвигается вперёд.
export function wallTimeToInstant(wall: string, timeZone: string): string | null {
  // формат проверяется здесь: Date.parse молча принимает и посторонний текст
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(wall)) return null;
  const naive = asUtc(wall);
  if (Number.isNaN(naive)) return null;

  const beforeShift = naive - offsetAt(naive - DAY_MS, timeZone);
  const afterShift = naive - offsetAt(naive + DAY_MS, timeZone);
  const exact = [beforeShift, afterShift].filter((instant) => wallTime(instant, timeZone) === wall);

  return new Date(exact.length ? Math.min(...exact) : beforeShift).toISOString();
}

export function formatDateTime(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone,
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(new Date(iso));
}

// все пояса, известные браузеру; текущий добавляется, даже если назван по-старому
export function timezoneOptions(current: string): string[] {
  const zones = new Set([...Intl.supportedValuesOf('timeZone'), 'UTC', current]);
  return [...zones].sort();
}
