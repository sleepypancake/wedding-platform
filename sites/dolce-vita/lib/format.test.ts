import { describe, expect, it } from 'vitest';
import type { PluralForms } from '@/content/ui';
import { formatCount, formatEventDate, timeLeft } from './format';

const ruHours: PluralForms = { one: 'час', few: 'часа', many: 'часов', other: 'часа' };

describe('formatEventDate', () => {
  const yerevan = { timezone: 'Asia/Yerevan' };

  it('одинаково «день  /  месяц  /  год» (с двойными пробелами, как в макете) на всех языках сайта', () => {
    for (const locale of ['ru', 'en', 'hy']) {
      expect(formatEventDate('2027-06-12T12:00:00.000Z', locale, yerevan)).toBe(
        '12  /  06  /  2027',
      );
    }
  });

  it('число — в часовом поясе места праздника, а не компьютера', () => {
    // 22:30 по UTC 1 января — уже 2 января в Ереване (+4)
    expect(formatEventDate('2027-01-01T22:30:00.000Z', 'en', yerevan)).toBe('02  /  01  /  2027');
    expect(formatEventDate('2027-01-01T22:30:00.000Z', 'en', { timezone: 'UTC' })).toBe(
      '01  /  01  /  2027',
    );
  });

  it('разделитель задаётся', () => {
    expect(formatEventDate('2027-06-12T12:00:00.000Z', 'ru', { ...yerevan, separator: '.' })).toBe(
      '12.06.2027',
    );
  });

  it('непонятная запись — пустая строка; неизвестный пояс — дата по UTC', () => {
    expect(formatEventDate('скоро', 'ru', yerevan)).toBe('');
    expect(formatEventDate('2027-06-12T12:00:00.000Z', 'ru', { timezone: 'Mars/Base' })).toBe(
      '12  /  06  /  2027',
    );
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
