import { cn } from 'cn';

// лист длиной 11 с острым кончиком; растёт из точки (0, 0) вправо
const LEAF = 'M0 0 C3 -3.2 7.5 -3.6 11 -1.2 C7.5 1.6 3 1.6 0 0 Z';

// листья вдоль веточки: точка на стебле, угол и сторона (вверх/вниз)
const LEAVES: { x: number; y: number; angle: number }[] = [
  { x: 72, y: 12.6, angle: 205 },
  { x: 66, y: 11.6, angle: 150 },
  { x: 60, y: 10.2, angle: 200 },
  { x: 54, y: 8.6, angle: 150 },
];

// Тонкая веточка под заголовком: только декор, цвет — золото `--ornament` (ADR-01 плана admin-design).
// Размер задаётся шириной (w-*), высота подстраивается.
export function Ornament({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 160 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1"
      strokeLinecap="round"
      className={cn('h-auto w-36 shrink-0 text-ornament', className)}
    >
      <path d="M4 13 H44" strokeOpacity="0.5" />
      <path d="M116 13 H156" strokeOpacity="0.5" />
      {[false, true].map((mirrored) => (
        <g key={String(mirrored)} transform={mirrored ? 'translate(160 0) scale(-1 1)' : undefined}>
          <path d="M80 13 C70 13.4 60 11.5 48 6.5" />
          {LEAVES.map(({ x, y, angle }) => (
            <path
              key={x}
              d={LEAF}
              transform={`translate(${x} ${y}) rotate(${angle})`}
              fill="currentColor"
              fillOpacity="0.35"
            />
          ))}
        </g>
      ))}
      <circle cx="80" cy="13" r="2" fill="currentColor" stroke="none" />
    </svg>
  );
}
