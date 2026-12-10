'use client';

import { useSyncExternalStore } from 'react';
import { BoatPath } from './boat-path';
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

// Линия расписания: при прокрутке по ней плывёт лодочка (boat-path.tsx). Без JavaScript, при
// «уменьшить движение» и при печати линия видна целиком, без лодки: это решает CSS и выбор ниже
// (ADR-03).
export function DrawnLine() {
  const reduced = useSyncExternalStore(subscribeReduce, reduceSnapshot, () => false);

  return (
    <div className="draw" aria-hidden="true">
      {reduced ? (
        <>
          <svg
            className="draw-narrow"
            viewBox={`0 0 ${LINE_BOX.width} ${LINE_BOX.height}`}
            preserveAspectRatio="none"
            focusable="false"
          >
            <path d={LINE_PATH} />
          </svg>
          <svg
            className="draw-wide"
            viewBox={`0 0 ${LINE_BOX_WIDE.width} ${LINE_BOX_WIDE.height}`}
            preserveAspectRatio="none"
            focusable="false"
          >
            <path d={LINE_PATH_WIDE} />
          </svg>
        </>
      ) : (
        <>
          <BoatPath d={LINE_PATH} box={LINE_BOX} className="draw-narrow" />
          <BoatPath d={LINE_PATH_WIDE} box={LINE_BOX_WIDE} className="draw-wide" />
        </>
      )}
    </div>
  );
}
