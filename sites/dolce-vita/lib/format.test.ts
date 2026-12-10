import { describe, expect, it } from 'vitest';
import type { PluralForms } from '@/content/types';
import { formatCount, formatEventDate, timeLeft } from './format';

const ruHours: PluralForms = { one: 'час', few: 'часа', many: 'часов', other: 'часа' };

describe('formatEventDate', () => {
  it('одинаково «день  /  месяц  /  год» (с двойными пробелами, как в макете) на всех языках сайта', () => {
    for (const locale of ['ru', 'en', 'hy']) {
      expect(formatEventDate('2027-06-12T16:00:00+04:00', locale)).toBe('12  /  06  /  2027');
    }
  });

  it('берёт числа записи как есть, независимо от часового пояса компьютера', () => {
    expect(formatEventDate('2027-01-02T00:30:00+04:00', 'en')).toBe('02  /  01  /  2027');
    expect(formatEventDate('2027-12-31T23:30:00-08:00', 'ru')).toBe('31  /  12  /  2027');
  });

  it('разделитель задаётся', () => {
    expect(formatEventDate('2027-06-12T16:00:00+04:00', 'ru', '.')).toBe('12.06.2027');
  });

  it('непонятная запись даёт пустую строку', () => {
    expect(formatEventDate('скоро', 'ru')).toBe('');
  });
});

describe('formatCount', () => {
  it('выбирает форму слова по правилам языка', () => {
    expect(formatCount(1, ruHours, 'ru')).toBe('1 час');
    expect(formatCount(3, ruHours, 'ru')).toBe('3 часа');
    expect(formatCount(12, ruHours, 'ru')).toBe('12 часов');
    expect(formatCount(21, ruHours, 'ru')).toBe('21 час');
  });

  it('в английском и армянском остаются две формы', () => {
    const en: PluralForms = { one: 'day', few: 'days', many: 'days', other: 'days' };
    expect(formatCount(1, en, 'en')).toBe('1 day');
    expect(formatCount(5, en, 'en')).toBe('5 days');
  });
});

describe('timeLeft', () => {
  const target = Date.parse('2027-06-12T12:00:00Z');

  it('считает целые дни и часы', () => {
    expect(timeLeft(target - (3 * 24 + 5) * 3_600_000 - 59 * 60_000, target)).toEqual({
      days: 3,
      hours: 5,
    });
  });

  it('после начала возвращает null', () => {
    expect(timeLeft(target, target)).toBeNull();
    expect(timeLeft(target + 1000, target)).toBeNull();
  });
});
