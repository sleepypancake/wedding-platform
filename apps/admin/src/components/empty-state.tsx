import type { ReactNode } from 'react';
import { cn } from 'cn';

// Пустое состояние: рисунок линией, текст и, если есть, действие
export function EmptyState({
  title,
  hint,
  action,
  className,
}: {
  title: ReactNode;
  hint?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-card/60 px-6 py-10 text-center',
        className,
      )}
    >
      <EnvelopeDrawing />
      <p className="font-heading text-xl font-semibold">{title}</p>
      {hint && <div className="max-w-sm text-muted-foreground">{hint}</div>}
      {action}
    </div>
  );
}

// Конверт с веточкой: тонкая линия, без смысла для чтения с экрана
function EnvelopeDrawing() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 96 72"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-16 w-20"
    >
      <g className="text-muted-foreground" stroke="currentColor" strokeWidth="1.25">
        <rect x="14" y="24" width="68" height="42" rx="3" />
        <path d="M14 27 L48 50 L82 27" />
        <path d="M14 64 L38 44" strokeOpacity="0.6" />
        <path d="M82 64 L58 44" strokeOpacity="0.6" />
      </g>
      <g className="text-ornament" stroke="currentColor" strokeWidth="1.25">
        <path d="M48 22 C48 16 50 10 56 5" />
        <path
          d="M50 15 C46 13 43 13 40 15 C43 17 47 17 50 15 Z"
          fill="currentColor"
          fillOpacity="0.25"
        />
        <path d="M53 9 C54 5 57 3 60 3 C59 6 56 9 53 9 Z" fill="currentColor" fillOpacity="0.25" />
        <circle cx="48" cy="50" r="2.5" fill="currentColor" fillOpacity="0.35" />
      </g>
    </svg>
  );
}
