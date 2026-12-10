import { describe, expect, it } from 'vitest';
import { DRAW_POINT, drawProgress } from './draw-progress';

describe('drawProgress', () => {
  const viewport = 800;
  const point = viewport * DRAW_POINT;

  it('даёт 0, пока блок ещё ниже точки на 65 % высоты окна', () => {
    expect(drawProgress(point, 1000, viewport)).toBe(0);
    expect(drawProgress(point + 400, 1000, viewport)).toBe(0);
  });

  it('даёт 1, когда точка дошла до конца блока и дальше', () => {
    expect(drawProgress(point - 1000, 1000, viewport)).toBe(1);
    expect(drawProgress(-5000, 1000, viewport)).toBe(1);
  });

  it('между границами растёт линейно', () => {
    expect(drawProgress(point - 250, 1000, viewport)).toBeCloseTo(0.25);
    expect(drawProgress(point - 500, 1000, viewport)).toBeCloseTo(0.5);
  });

  it('не убывает при прокрутке вниз', () => {
    let previous = -1;
    for (let top = point + 200; top >= point - 1200; top -= 50) {
      const value = drawProgress(top, 1000, viewport);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
  });

  it('зажимает значение в [0; 1]', () => {
    for (const top of [-1e9, -1, 0, 1, 1e9]) {
      const value = drawProgress(top, 1000, viewport);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
  });

  it('пустой блок, окно без высоты и нечисловые значения дают линию целиком', () => {
    expect(drawProgress(100, 0, viewport)).toBe(1);
    expect(drawProgress(100, -5, viewport)).toBe(1);
    expect(drawProgress(100, 1000, 0)).toBe(1);
    expect(drawProgress(Number.NaN, 1000, viewport)).toBe(1);
    expect(drawProgress(100, Number.NaN, viewport)).toBe(1);
  });
});
