import type { PluralForms } from '@/content/types';

// Дата праздника «день / месяц / год» одинаково на всех языках (ADR-04). Числа берутся из
// записи даты как есть (это время на месте праздника), форматирует их Intl.
export function formatEventDate(iso: string, locale: string, separator = '  /  '): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return '';
  const [, year, month, day] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  const parts = new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    numberingSystem: 'latn',
  }).formatToParts(date);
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
