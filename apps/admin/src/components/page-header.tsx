import type { ReactNode } from 'react';
import { cn } from 'cn';
import { Ornament } from '@/components/ornament';

// Заголовок страницы: засечки, тонкий орнамент под ним, подпись и действия справа
export function PageHeader({
  title,
  as: Heading = 'h1',
  id,
  description,
  actions,
  className,
}: {
  title: ReactNode;
  as?: 'h1' | 'h2';
  id?: string;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-wrap items-end justify-between gap-x-4 gap-y-3', className)}>
      <div className="flex min-w-0 flex-col gap-1">
        <Heading
          id={id}
          className="font-heading text-[1.75rem] leading-tight font-semibold break-words sm:text-[2rem]"
        >
          {title}
        </Heading>
        <Ornament className="-ml-1" />
        {description && <div className="text-muted-foreground">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
