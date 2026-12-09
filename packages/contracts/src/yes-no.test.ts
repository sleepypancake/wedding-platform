import { describe, expect, it } from 'vitest';
import { parseYesNo } from './yes-no.js';

describe('значение ячейки «да / нет»', () => {
  it.each(['да', 'Да', ' ДА ', 'yes', 'Yes', 'y', 'true', 'TRUE', '1', '+'])('%j — да', (value) => {
    expect(parseYesNo(value)).toBe(true);
  });

  it.each(['нет', 'Нет', 'no', 'No', 'n', 'false', '0', '-', '', '   '])('%j — нет', (value) => {
    expect(parseYesNo(value)).toBe(false);
  });

  it('пустая ячейка — нет', () => {
    expect(parseYesNo(undefined)).toBe(false);
    expect(parseYesNo(null)).toBe(false);
  });

  it.each(['дп', 'может быть', '2', 'yes!', '++'])('%j — непонятно', (value) => {
    expect(parseYesNo(value)).toBeNull();
  });
});
