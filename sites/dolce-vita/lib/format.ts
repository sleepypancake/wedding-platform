import type { PluralForms } from '@/content/ui';

// Дата праздника «день / месяц / год» одинаково на всех языках (ADR-04 тестового сайта).
// Число берётся в часовом поясе места праздника, а не компьютера гостя.
export function formatEventDate(
  iso: string,
  locale: string,
  { timezone, separator = '  /  ' }: { timezone: string; separator?: string },
): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const format = (timeZone: string) =>
    new Intl.DateTimeFormat(locale, {
      timeZone,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      numberingSystem: 'latn',
    }).formatToParts(date);
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = format(timezone);
  } catch {
    // неизвестный часовой пояс: лучше дата по UTC, чем пустое место
    parts = format('UTC');
  }
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return [pick('day'), pick('month'), pick('year')].join(separator);
}

// «12 часов»: форма слова выбирает Intl.PluralRules языка страницы
export function formatCount(count: number, forms: PluralForms, locale: string): string {
  const category = new Intl.PluralRules(locale).select(count);
  const word = category in forms ? forms[category as keyof PluralForms] : forms.other;
  return `${count} ${word}`;
}

// Сколько осталось до начала: целые дни и часы; null — время пришло
export function timeLeft(now: number, target: number): { days: number; hours: number } | null {
  const left = target - now;
  if (!(left > 0)) return null;
  const hours = Math.floor(left / 3_600_000);
  return { days: Math.floor(hours / 24), hours: hours % 24 };
}
