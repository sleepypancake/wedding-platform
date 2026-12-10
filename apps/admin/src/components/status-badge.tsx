import type { ReactNode } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from 'cn';

// Статус всегда подписан текстом: цвет только помогает (ADR-01 плана admin-design)
const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
  {
    variants: {
      tone: {
        neutral: 'bg-secondary text-secondary-foreground',
        success: 'bg-primary/12 text-primary',
        muted: 'bg-muted text-muted-foreground',
        danger: 'bg-destructive/10 text-destructive',
        // золото — только рамкой, текст остаётся тёмным
        festive: 'bg-card text-foreground ring-1 ring-ornament',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);

export function StatusBadge({
  tone,
  children,
  className,
}: VariantProps<typeof badgeVariants> & { children: ReactNode; className?: string }) {
  return <span className={cn(badgeVariants({ tone }), className)}>{children}</span>;
}
