import { useState } from 'react';
import type { MeResponse } from '@wedding/contracts';
import { Link, useOutletContext } from 'react-router';
import { ApiStatus } from '@/api-status';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { ROLE_NAMES, STATUS_NAMES } from '@/lib/labels';
import { CreateWeddingDialog } from '@/pages/create-wedding-dialog';

export function HomePage() {
  const { weddings, isPlatformAdmin } = useOutletContext<MeResponse>();
  const [creating, setCreating] = useState(false);

  return (
    <>
      <PageHeader
        title="Мои свадьбы"
        actions={
          isPlatformAdmin && <Button onClick={() => setCreating(true)}>Новая свадьба</Button>
        }
      />
      {weddings.length === 0 ? (
        <EmptyState title="Свадеб пока нет" />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {weddings.map((wedding) => (
            <li
              key={wedding.id}
              // ссылка — только имя, а нажать можно на всю карточку (after:inset-0)
              className="relative flex flex-col items-start gap-3 rounded-xl bg-card p-5 shadow-card ring-1 ring-border/50 transition-shadow has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-ring hover:ring-ornament"
            >
              <Link
                to={`/weddings/${wedding.id}`}
                className="font-heading text-2xl leading-tight font-semibold break-words outline-none after:absolute after:inset-0 after:rounded-xl"
              >
                {wedding.name}
              </Link>
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span>{ROLE_NAMES[wedding.role]}</span>
                {wedding.status === 'ARCHIVED' && (
                  <StatusBadge tone="muted">{STATUS_NAMES.ARCHIVED}</StatusBadge>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <ApiStatus />
      {creating && <CreateWeddingDialog onClose={() => setCreating(false)} />}
    </>
  );
}
