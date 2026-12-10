import { useQuery } from '@tanstack/react-query';
import { listAlbumsOptions } from '@wedding/api-client/react-query';
import type { MeResponse, Permission } from '@wedding/contracts';
import { Link, NavLink, Outlet, useOutletContext, useParams } from 'react-router';
import { apiClient } from '@/api';
import { ROLE_NAMES, STATUS_NAMES } from '@/lib/labels';
import type { WeddingContext } from '@/pages/wedding/wedding-context';

const TABS: { path: string; label: string; permission: Permission }[] = [
  { path: '', label: 'Настройки', permission: 'wedding.view' },
  { path: 'guests', label: 'Гости', permission: 'guests.view' },
  { path: 'invitations', label: 'Приглашения', permission: 'invitations.manage' },
  { path: 'responses', label: 'Ответы', permission: 'guests.view' },
  { path: 'questions', label: 'Анкета', permission: 'settings.edit' },
  { path: 'gallery', label: 'Фото', permission: 'gallery.manage' },
  { path: 'members', label: 'Участники', permission: 'members.manage' },
];

// Каркас одной свадьбы. Права из GET /auth/me только скрывают лишнее: решает всегда API.
export function WeddingLayout() {
  const me = useOutletContext<MeResponse>();
  const { weddingId } = useParams();
  const wedding = me.weddings.find(({ id }) => id === weddingId);

  if (!wedding) {
    return (
      <>
        <p role="alert">Свадьба не найдена</p>
        <Link to="/" className="underline">
          К списку свадеб
        </Link>
      </>
    );
  }

  const can = (permission: Permission) => wedding.permissions.includes(permission);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-[2rem] leading-tight font-semibold break-words sm:text-[2.5rem]">
          {wedding.name}
        </h1>
        <p className="text-sm text-muted-foreground">
          {ROLE_NAMES[wedding.role]} · {STATUS_NAMES[wedding.status]}
        </p>
      </div>
      <nav aria-label="Разделы свадьбы" className="flex flex-wrap gap-1 border-b border-border/70">
        {TABS.filter((tab) => can(tab.permission)).map((tab) => (
          <NavLink
            key={tab.path}
            to={tab.path}
            // раздел остаётся выбранным и внутри альбома и очереди проверки
            end={tab.path !== 'gallery'}
            className="-mb-px rounded-t-md border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60 aria-[current=page]:border-primary aria-[current=page]:text-primary"
          >
            {tab.label}
            {tab.path === 'gallery' && <PendingBadge weddingId={wedding.id} />}
          </NavLink>
        ))}
      </nav>
      <Outlet key={wedding.id} context={{ wedding, can } satisfies WeddingContext} />
    </>
  );
}

// Сколько фото ждёт проверки. Тот же запрос, что и у страницы «Фото»: лишнего обращения к API нет.
function PendingBadge({ weddingId }: { weddingId: string }) {
  const albums = useQuery(listAlbumsOptions({ client: apiClient, path: { weddingId } }));
  const pending = albums.data?.reduce((sum, album) => sum + album.pendingCount, 0) ?? 0;

  if (pending === 0) return null;

  return (
    <span
      aria-label={`ждут проверки: ${pending}`}
      className="ml-1.5 rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground"
    >
      {pending}
    </span>
  );
}
