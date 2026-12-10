import { describe, expect, it } from 'vitest';
import { bendOrder, buildLinePath, WIDE_SCALE } from './line-paths';

// Исходные пути макета (до плана site-content): на восьми событиях линия должна совпасть
const FIGMA_NARROW =
  'M89.2776 0.0651652C114.292 190.36 474.133 173.921 270.093 293.478C66.0519 413.036 413.313 464.844 284.807 560.988C198.24 625.754 -24.3677 704.451 2.77957 894.752C29.9269 1085.05 198.482 896.246 297.56 1087.04C394.185 1292.28 1.84964 1051.68 172.5 1346.57C235 1454.57 479 1456.07 188 1514.57C188 1514.57 -36.4998 1553.07 16.5003 1724.57C47.9949 1826.48 171.528 1874.27 276 1848.07C516.337 1787.79 250.313 2149.83 421 2222.57';
const FIGMA_WIDE =
  'M169.6 0.1C217.2 190.4 900.9 173.9 513.2 293.5C125.5 413 785.3 464.8 541.1 561C376.7 625.8 -46.3 704.5 5.3 894.8C56.9 1085 377.1 896.2 565.4 1087C749 1292.3 3.5 1051.7 327.8 1346.6C446.5 1454.6 910.1 1456.1 357.2 1514.6C357.2 1514.6 -69.3 1553.1 31.4 1724.6C91.2 1826.5 325.9 1874.3 524.4 1848.1C981 1787.8 475.6 2149.8 799.9 2222.6';

const numbers = (d: string) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
const ys = (d: string) => numbers(d).filter((_, index) => index % 2 === 1);

describe('линия расписания', () => {
  it('на 8 событиях — рисунок из макета (узкий и широкий)', () => {
    const narrow = buildLinePath(8);
    const wide = buildLinePath(8, WIDE_SCALE);
    numbers(narrow.d).forEach((value, index) =>
      expect(value).toBeCloseTo(numbers(FIGMA_NARROW)[index]!, 1),
    );
    numbers(wide.d).forEach((value, index) =>
      expect(Math.abs(value - numbers(FIGMA_WIDE)[index]!)).toBeLessThan(0.2),
    );
    expect(narrow.box).toEqual({ width: 421.196, height: 2223.03 });
    expect(wide.box).toEqual({ width: 800.272, height: 2223.03 });
  });

  it.each([1, 4, 8, 10, 12, 15])('%i событий: изгиб на событие и последний к краю', (rows) => {
    const { d } = buildLinePath(rows);
    expect(d.match(/C/g)).toHaveLength(rows + 1);
    expect(bendOrder(rows)).toHaveLength(rows);
  });

  it.each([1, 4, 12, 15])(
    '%i событий: линия непрерывна и идёт сверху вниз до конца рамки',
    (rows) => {
      const { d, box } = buildLinePath(rows);
      const values = numbers(d);
      // каждый изгиб начинается там, где кончился предыдущий: конец — последняя пара чисел
      const end = values.slice(-2);
      expect(end[0]).toBeCloseTo(421, 0);
      expect(box.height).toBeCloseTo(end[1]! + 0.46, 1);
      // концы изгибов идут вниз
      const endsY = ys(d).filter((_, index) => index % 3 === 0);
      expect([...endsY].sort((a, b) => a - b)).toEqual(endsY);
      expect(values.every(Number.isFinite)).toBe(true);
    },
  );

  it('после восьми изгибы повторяются со второго, по кругу', () => {
    expect(bendOrder(15)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 1, 2, 3, 4, 5, 6, 7]);
    expect(bendOrder(0)).toEqual([0]);
  });
});
