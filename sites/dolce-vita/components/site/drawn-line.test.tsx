import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DrawnLine } from './drawn-line';
import { buildLinePath, WIDE_SCALE } from './line-paths';

// линия на восемь событий — исходный рисунок макета
const { d: LINE_PATH, box: LINE_BOX } = buildLinePath(8);
const { d: LINE_PATH_WIDE, box: LINE_BOX_WIDE } = buildLinePath(8, WIDE_SCALE);

// jsdom не считает геометрию SVG и кадры анимации: подменяем их, чтобы пройти цикл лодки
const LENGTH = 1000;
let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;
let rectTop: number;
let rectHeight: number;

function runFrame(now: number) {
  const queued = [...frames.entries()];
  frames.clear();
  act(() => queued.forEach(([, callback]) => callback(now)));
}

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
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    frames = new Map();
    nextFrame = 1;
    rectTop = 300;
    rectHeight = 1000;
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.set(nextFrame, callback);
      return nextFrame++;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    // путь — отрезок слева направо: точка с длиной L стоит в (L / 10, L / 5)
    const geometry = SVGElement.prototype as unknown as {
      getTotalLength: () => number;
      getPointAtLength: (at: number) => { x: number; y: number };
    };
    geometry.getTotalLength = () => LENGTH;
    geometry.getPointAtLength = (at) => ({ x: at / 10, y: at / 5 });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      () =>
        ({
          top: rectTop,
          height: rectHeight,
          width: 400,
          left: 0,
          right: 400,
          bottom: rectTop + rectHeight,
        }) as DOMRect,
    );
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('движение разрешено: два слоя (узкий и широкий) с путями из макета, скрытые от программ чтения', () => {
    mockReducedMotion(false);
    const { container } = render(<DrawnLine rows={8} />);

    expect(container.querySelector('.draw')).toHaveAttribute('aria-hidden', 'true');
    const trails = Array.from(container.querySelectorAll('path.boat-trail'));
    expect(trails.map((path) => path.getAttribute('d'))).toEqual([LINE_PATH, LINE_PATH_WIDE]);
    for (const path of trails) expect(path).toHaveAttribute('pathLength', '1');

    const lines = Array.from(container.querySelectorAll('svg[viewBox]'));
    expect(lines.map((svg) => svg.getAttribute('viewBox'))).toEqual([
      `0 0 ${LINE_BOX.width} ${LINE_BOX.height}`,
      `0 0 ${LINE_BOX_WIDE.width} ${LINE_BOX_WIDE.height}`,
    ]);
    // слой лодки — пиксели без viewBox и без растяжения: лодку не сплющивает
    const layers = Array.from(container.querySelectorAll('svg.boat-layer'));
    expect(layers).toHaveLength(2);
    for (const layer of layers) {
      expect(layer).not.toHaveAttribute('viewBox');
      expect(layer).not.toHaveAttribute('preserveAspectRatio');
    }
  });

  it('до первого кадра лодка скрыта (CSS), след линии не нарисован', () => {
    mockReducedMotion(false);
    const { container } = render(<DrawnLine rows={8} />);
    // стили `.boat` и `.boat-trail` лежат в site.css; здесь проверяем, что у лодки нет
    // своего «показать» до запуска цикла
    expect(container.querySelector<SVGGElement>('.boat')!.style.visibility).toBe('');
  });

  it('кадр: лодка стоит на линии (в пикселях слоя), след нарисован до неё', () => {
    mockReducedMotion(false);
    const { container } = render(<DrawnLine rows={8} />);

    runFrame(100);

    // прогресс: (800 · 0,65 − 300) / 1000 = 0,22 → длина 220 → точка (22, 44) в единицах пути;
    // слой 400 px при ширине пути LINE_BOX.width → масштаб по x, по y — 1000 / высота пути
    const boat = container.querySelector<SVGGElement>('.boat')!;
    const match = /translate\(([-\d.e]+) ([-\d.e]+)\)/.exec(boat.getAttribute('transform') ?? '');
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBeCloseTo(22 * (400 / LINE_BOX.width), 3);
    expect(Number(match![2])).toBeCloseTo(44 * (1000 / LINE_BOX.height), 3);
    expect(boat.style.visibility).toBe('visible');

    const trail = container.querySelector<SVGPathElement>('path.boat-trail')!;
    expect(Number(trail.style.strokeDashoffset)).toBeCloseTo(1 - 0.22, 3);
  });

  it('прокрутка вниз: лодка плывёт вперёд, за кормой появляются пузырьки, потом тают', () => {
    mockReducedMotion(false);
    const { container } = render(<DrawnLine rows={8} />);
    runFrame(100);

    rectTop = -300; // страница прокручена: цель 0,82
    let now = 100;
    for (let i = 0; i < 12; i++) runFrame((now += 16));
    expect(container.querySelectorAll('.boat-layer circle').length).toBeGreaterThan(0);
    const trail = container.querySelector<SVGPathElement>('path.boat-trail')!;
    expect(Number(trail.style.strokeDashoffset)).toBeLessThan(0.78);

    // прокрутка остановилась и лодка доплыла: пузырьки исчезают за секунду-другую
    for (let i = 0; i < 400; i++) runFrame((now += 16));
    expect(container.querySelectorAll('.boat-layer circle')).toHaveLength(0);
    expect(Number(trail.style.strokeDashoffset)).toBeCloseTo(1 - 0.82, 3);
  });

  it('скрытый слой (другая ширина экрана) не двигает лодку', () => {
    mockReducedMotion(false);
    rectHeight = 0;
    const { container } = render(<DrawnLine rows={8} />);
    runFrame(100);
    expect(container.querySelector<SVGGElement>('.boat')!.style.visibility).toBe('');
  });

  it('блок ушёл с экрана: лодка сначала доплывает до места, потом кадры останавливаются', () => {
    mockReducedMotion(false);
    const callbacks: IntersectionObserverCallback[] = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: IntersectionObserverCallback) {
          callbacks.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );
    const { container } = render(<DrawnLine rows={8} />);
    runFrame(100);

    rectTop = -300; // прокрутили вниз, и блок исчез с экрана
    act(() =>
      callbacks.forEach((callback) =>
        callback(
          [{ isIntersecting: false } as IntersectionObserverEntry],
          {} as IntersectionObserver,
        ),
      ),
    );
    let now = 100;
    for (let i = 0; i < 600; i++) runFrame((now += 16));

    const trail = container.querySelector<SVGPathElement>('path.boat-trail')!;
    expect(Number(trail.style.strokeDashoffset)).toBeCloseTo(1 - 0.82, 3);
    expect(frames.size).toBe(0);
  });

  it('при размонтировании кадры и пузырьки убираются', () => {
    mockReducedMotion(false);
    const { container, unmount } = render(<DrawnLine rows={8} />);
    runFrame(100);
    expect(frames.size).toBeGreaterThan(0);
    unmount();
    expect(frames.size).toBe(0);
    expect(container.querySelectorAll('.boat-layer circle')).toHaveLength(0);
  });

  it('«уменьшить движение»: только линия, без лодки и без циклов кадров', () => {
    mockReducedMotion(true);
    const { container } = render(<DrawnLine rows={8} />);

    expect(container.querySelector('.boat, .boat-layer, .boat-trail')).toBeNull();
    const paths = Array.from(container.querySelectorAll('path'));
    expect(paths.map((path) => path.getAttribute('d'))).toEqual([LINE_PATH, LINE_PATH_WIDE]);
    expect(frames.size).toBe(0);
  });

  it('настройка меняется на лету: лодка уходит и возвращается', () => {
    const media = mockReducedMotion(false);
    const { container } = render(<DrawnLine rows={8} />);
    expect(container.querySelector('.boat')).not.toBeNull();

    act(() => media.change(true));
    expect(container.querySelector('.boat')).toBeNull();
    expect(frames.size).toBe(0);

    act(() => media.change(false));
    expect(container.querySelector('.boat')).not.toBeNull();
  });

  it('без matchMedia (старые браузеры) линия рисуется как при разрешённом движении', () => {
    // @ts-expect-error — окружение без matchMedia
    window.matchMedia = undefined;
    const { container } = render(<DrawnLine rows={8} />);
    expect(container.querySelector('.boat')).not.toBeNull();
  });
});
