'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useMotionValue, useScroll, useSpring } from 'motion/react';
import { drawProgress } from '@/lib/draw-progress';
import { LINE_BOX, LINE_BOX_WIDE, LINE_PATH, LINE_PATH_WIDE } from './line-paths';

const REDUCE = '(prefers-reduced-motion: reduce)';

// Настройка «уменьшить движение» с учётом смены на лету (ADR-03)
function subscribeReduce(onChange: () => void) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const query = window.matchMedia(REDUCE);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

const reduceSnapshot = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia(REDUCE).matches;

// Пишет прогресс прокрутки в --draw на элементе линии. Монтируется только когда движение
// разрешено: при «уменьшить движение» подписки на прокрутку нет вовсе.
function ScrollDraw({ target }: { target: React.RefObject<HTMLElement | null> }) {
  const { scrollY } = useScroll();
  const raw = useMotionValue(1);
  const smooth = useSpring(raw, { stiffness: 140, damping: 28, mass: 0.4, restDelta: 0.0005 });

  useEffect(() => {
    const element = target.current;
    if (!element) return;

    const measure = () => {
      const rect = element.getBoundingClientRect();
      return drawProgress(rect.top, rect.height, window.innerHeight);
    };
    const write = (value: number) => element.style.setProperty('--draw', value.toFixed(4));

    // первый кадр — без пружины: страница, открытая посреди прокрутки, не «доезжает» с нуля
    const first = measure();
    raw.set(first);
    smooth.jump(first);
    write(first);

    const update = () => raw.set(measure());
    const stops = [smooth.on('change', write), scrollY.on('change', update)];
    window.addEventListener('resize', update);
    return () => {
      stops.forEach((stop) => stop());
      window.removeEventListener('resize', update);
    };
  }, [target, raw, smooth, scrollY]);

  return null;
}

// Линия расписания, которая «дорисовывается» при прокрутке. Без JavaScript, при «уменьшить
// движение» и при печати видна целиком — это решает CSS (app/site.css), а не скрипт.
export function DrawnLine() {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useSyncExternalStore(subscribeReduce, reduceSnapshot, () => false);

  useEffect(() => {
    if (reduced) ref.current?.style.removeProperty('--draw');
  }, [reduced]);

  return (
    <div className="draw" ref={ref} aria-hidden="true">
      <svg
        className="draw-narrow"
        viewBox={`0 0 ${LINE_BOX.width} ${LINE_BOX.height}`}
        preserveAspectRatio="none"
        focusable="false"
      >
        <path d={LINE_PATH} pathLength={1} />
      </svg>
      <svg
        className="draw-wide"
        viewBox={`0 0 ${LINE_BOX_WIDE.width} ${LINE_BOX_WIDE.height}`}
        preserveAspectRatio="none"
        focusable="false"
      >
        <path d={LINE_PATH_WIDE} pathLength={1} />
      </svg>
      {reduced ? null : <ScrollDraw target={ref} />}
    </div>
  );
}
