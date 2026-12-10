'use client';

import { useSyncExternalStore } from 'react';
import { BoatPath } from './boat-path';
import { buildLinePath, WIDE_SCALE } from './line-paths';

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

// Линия расписания на `rows` событий: форма строится по их числу (line-paths.ts). При прокрутке
// по ней плывёт лодочка (boat-path.tsx). Без JavaScript, при «уменьшить движение» и при печати
// линия видна целиком, без лодки: это решает CSS и выбор ниже (ADR-03).
export function DrawnLine({ rows }: { rows: number }) {
  const reduced = useSyncExternalStore(subscribeReduce, reduceSnapshot, () => false);
  const narrow = buildLinePath(rows);
  const wide = buildLinePath(rows, WIDE_SCALE);

  return (
    <div className="draw" aria-hidden="true">
      {reduced ? (
        <>
          <svg
            className="draw-narrow"
            viewBox={`0 0 ${narrow.box.width} ${narrow.box.height}`}
            preserveAspectRatio="none"
            focusable="false"
          >
            <path d={narrow.d} />
          </svg>
          <svg
            className="draw-wide"
            viewBox={`0 0 ${wide.box.width} ${wide.box.height}`}
            preserveAspectRatio="none"
            focusable="false"
          >
            <path d={wide.d} />
          </svg>
        </>
      ) : (
        <>
          <BoatPath d={narrow.d} box={narrow.box} className="draw-narrow" />
          <BoatPath d={wide.d} box={wide.box} className="draw-wide" />
        </>
      )}
    </div>
  );
}
