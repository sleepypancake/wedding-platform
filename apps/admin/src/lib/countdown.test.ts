import { describe, expect, it } from 'vitest';
import { countdownText, daysUntil, formatDate } from '@/lib/countdown';

// 2027-06-10 12:00 по Москве
const NOW = Date.parse('2027-06-10T09:00:00Z');

describe('обратный отсчёт до свадьбы', () => {
  it('считает календарные дни в поясе свадьбы, а не браузера', () => {
    // 23:30 по UTC 10 июня — уже 11 июня в Ереване (UTC+4)
    const late = Date.parse('2027-06-10T23:30:00Z');
    expect(daysUntil('2027-06-12T10:00:00+04:00', 'Asia/Yerevan', late)).toBe(1);
    expect(daysUntil('2027-06-12T10:00:00+04:00', 'UTC', late)).toBe(2);
  });

  it('в день свадьбы — «сегодня», накануне — «завтра»', () => {
    expect(countdownText('2027-06-10T18:00:00+03:00', 'Europe/Moscow', NOW)).toBe(
      'Свадьба сегодня',
    );
    expect(countdownText('2027-06-11T18:00:00+03:00', 'Europe/Moscow', NOW)).toBe('Свадьба завтра');
  });

  it('склоняет «день» по числу', () => {
    const text = (date: string) => countdownText(`${date}T18:00:00+03:00`, 'Europe/Moscow', NOW);
    expect(text('2027-06-12')).toBe('До свадьбы 2 дня');
    expect(text('2027-06-15')).toBe('До свадьбы 5 дней');
    expect(text('2027-07-01')).toBe('До свадьбы 21 день');
    expect(text('2027-07-04')).toBe('До свадьбы 24 дня');
    expect(text('2027-06-21')).toBe('До свадьбы 11 дней');
  });

  it('после свадьбы и при неизвестном поясе строки нет', () => {
    expect(countdownText('2027-06-09T18:00:00+03:00', 'Europe/Moscow', NOW)).toBeNull();
    expect(countdownText('2027-06-20T18:00:00+03:00', 'Mars/Olympus', NOW)).toBeNull();
    expect(countdownText('не дата', 'Europe/Moscow', NOW)).toBeNull();
  });

  it('дата показывается в поясе свадьбы', () => {
    // 22:00 по UTC 14 июня — уже 15 июня в Ереване
    expect(formatDate('2027-06-14T22:00:00Z', 'Asia/Yerevan')).toBe('15 июня 2027 г.');
  });

  it('неизвестный браузеру пояс не роняет показ даты', () => {
    expect(formatDate('2027-06-14T12:00:00Z', 'Mars/Olympus')).toMatch(/июня 2027 г\./);
  });
});
