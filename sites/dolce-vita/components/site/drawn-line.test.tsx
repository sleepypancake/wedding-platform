import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const scroll = vi.hoisted(() => ({ useScroll: vi.fn() }));

vi.mock('motion/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('motion/react')>();
  return {
    ...actual,
    useScroll: scroll.useScroll.mockImplementation(() => ({
      scrollY: actual.motionValue(0),
    })),
  };
});

import { DrawnLine } from './drawn-line';
import { LINE_PATH, LINE_PATH_WIDE } from './line-paths';

function mockReducedMotion(reduce: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    matches: reduce,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  };
  window.matchMedia = vi.fn(() => query) as unknown as typeof window.matchMedia;
  return {
    change(next: boolean) {
      query.matches = next;
      listeners.forEach((listener) => listener());
    },
  };
}

describe('DrawnLine', () => {
  const original = window.matchMedia;
  beforeEach(() => {
    scroll.useScroll.mockClear();
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
  });
  afterEach(() => {
    window.matchMedia = original;
    vi.restoreAllMocks();
  });

  it('два пути из макета с pathLength=1, у обоих рисунок скрыт от программ чтения', () => {
    mockReducedMotion(false);
    const { container } = render(<DrawnLine />);

    expect(container.querySelector('.draw')).toHaveAttribute('aria-hidden', 'true');
    const paths = Array.from(container.querySelectorAll('path'));
    expect(paths.map((path) => path.getAttribute('d'))).toEqual([LINE_PATH, LINE_PATH_WIDE]);
    for (const path of paths) expect(path).toHaveAttribute('pathLength', '1');
    for (const svg of container.querySelectorAll('svg')) {
      expect(svg).toHaveAttribute('preserveAspectRatio', 'none');
      expect(svg).toHaveAttribute('focusable', 'false');
    }
  });

  it('широкий путь — тот же рисунок: число команд и конечные точки совпадают с поправкой по x', () => {
    const letters = (d: string) => d.replace(/[^MC]/g, '');
    expect(letters(LINE_PATH_WIDE)).toBe(letters(LINE_PATH));
    const nums = (d: string) => d.match(/-?\d+\.?\d*/g)!.map(Number);
    const narrow = nums(LINE_PATH);
    const wide = nums(LINE_PATH_WIDE);
    expect(wide).toHaveLength(narrow.length);
    narrow.forEach((value, index) => {
      // чётные числа — x (×1,9), нечётные — y (без изменений)
      expect(wide[index]).toBeCloseTo(index % 2 === 0 ? value * 1.9 : value, 0);
    });
  });

  it('движение разрешено: подписывается на прокрутку и пишет --draw', () => {
    mockReducedMotion(false);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      top: 300,
      height: 1000,
    } as DOMRect);
    const { container } = render(<DrawnLine />);

    expect(scroll.useScroll).toHaveBeenCalled();
    // (800 · 0,65 − 300) / 1000
    expect((container.querySelector('.draw') as HTMLElement).style.getPropertyValue('--draw')).toBe(
      '0.2200',
    );
  });

  it('«уменьшить движение»: нет подписки на прокрутку, --draw не задан', () => {
    mockReducedMotion(true);
    const { container } = render(<DrawnLine />);

    expect(scroll.useScroll).not.toHaveBeenCalled();
    expect((container.querySelector('.draw') as HTMLElement).style.getPropertyValue('--draw')).toBe(
      '',
    );
  });

  it('настройка меняется на лету: подписка снимается и ставится обратно', () => {
    const media = mockReducedMotion(false);
    const { container } = render(<DrawnLine />);
    const draw = container.querySelector('.draw') as HTMLElement;
    expect(scroll.useScroll).toHaveBeenCalledTimes(1);

    act(() => media.change(true));
    // подписчик на прокрутку размонтирован, переменная убрана
    expect(draw.style.getPropertyValue('--draw')).toBe('');
    scroll.useScroll.mockClear();
    act(() => media.change(false));
    expect(scroll.useScroll).toHaveBeenCalled();
  });

  it('без matchMedia (старые браузеры) линия рисуется как при разрешённом движении', () => {
    // @ts-expect-error — окружение без matchMedia
    window.matchMedia = undefined;
    expect(() => render(<DrawnLine />)).not.toThrow();
    expect(scroll.useScroll).toHaveBeenCalled();
  });
});
