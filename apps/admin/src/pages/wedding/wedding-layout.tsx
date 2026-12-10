import { useQuery } from '@tanstack/react-query';
import { getWeddingOptions, listAlbumsOptions } from '@wedding/api-client/react-query';
import type { MeResponse, MeWedding, Permission } from '@wedding/contracts';
import {
  ClipboardList,
  Globe,
  Images,
  Mail,
  MessageSquareText,
  Settings,
  UserCog,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, NavLink, Outlet, useOutletContext, useParams } from 'react-router';
import { apiClient } from '@/api';
import { Ornament } from '@/components/ornament';
import { StatusBadge } from '@/components/status-badge';
import { countdownText, formatDate } from '@/lib/countdown';
import { ROLE_NAMES, STATUS_NAMES } from '@/lib/labels';
import { WEDDING_STATUS_TONES } from '@/lib/status-tones';
import type { WeddingContext } from '@/pages/wedding/wedding-context';

// Разделы свадьбы. Новый раздел — одна строка здесь (ADR-03 плана admin-design)
const TABS: { path: string; label: string; permission: Permission; icon: LucideIcon }[] = [
  { path: '', label: 'Настройки', permission: 'wedding.view', icon: Settings },
  { path: 'guests', label: 'Гости', permission: 'guests.view', icon: Users },
  { path: 'invitations', label: 'Приглашения', permission: 'invitations.manage', icon: Mail },
  { path: 'responses', label: 'Ответы', permission: 'guests.view', icon: MessageSquareText },
  { path: 'questions', label: 'Анкета', permission: 'settings.edit', icon: ClipboardList },
  { path: 'site', label: 'Сайт', permission: 'content.edit', icon: Globe },
  { path: 'gallery', label: 'Фото', permission: 'gallery.manage', icon: Images },
  { path: 'members', label: 'Участники', permission: 'members.manage', icon: UserCog },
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
      <WeddingCard wedding={wedding} canView={can('wedding.view')} />
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:items-start lg:gap-10">
        <SectionNav wedding={wedding} can={can} />
        <div className="flex min-w-0 flex-col gap-6">
          <Outlet key={wedding.id} context={{ wedding, can } satisfies WeddingContext} />
        </div>
      </div>
    </>
  );
}

// Карточка свадьбы: имя пары, дата и «до свадьбы N дней». Дата — из того же запроса,
// что у «Настроек»: отдельного обращения к API нет, без даты строки нет.
function WeddingCard({ wedding, canView }: { wedding: MeWedding; canView: boolean }) {
  const details = useQuery({
    ...getWeddingOptions({ client: apiClient, path: { weddingId: wedding.id } }),
    enabled: canView,
  });
  const eventDate = details.data?.eventDate;
  const timezone = details.data?.timezone;
  const countdown = eventDate && timezone ? countdownText(eventDate, timezone) : null;

  return (
    <section
      aria-labelledby="wedding-name"
      className="paper-wash flex flex-col items-start gap-2 rounded-xl px-5 py-5 shadow-card ring-1 ring-border/50 sm:px-7 sm:py-6"
    >
      <div className="flex flex-wrap gap-2">
        <StatusBadge tone="neutral">{ROLE_NAMES[wedding.role]}</StatusBadge>
        <StatusBadge tone={WEDDING_STATUS_TONES[wedding.status]}>
          {STATUS_NAMES[wedding.status]}
        </StatusBadge>
      </div>
      <h1
        id="wedding-name"
        className="max-w-full font-heading text-[2rem] leading-tight font-semibold break-words sm:text-[2.5rem]"
      >
        {wedding.name}
      </h1>
      <Ornament className="-ml-1" />
      {eventDate && timezone && (
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="font-heading text-xl font-semibold">
            {formatDate(eventDate, timezone)}
          </span>
          {countdown && <span className="text-sm text-muted-foreground">{countdown}</span>}
        </p>
      )}
    </section>
  );
}

// Разделы: на телефоне — прокручиваемая полоса с мягкими краями, на компьютере — список слева.
// Это обычные ссылки со своими адресами: «Назад» браузера работает как раньше.
function SectionNav({
  wedding,
  can,
}: {
  wedding: MeWedding;
  can: (permission: Permission) => boolean;
}) {
  const nav = useRef<HTMLElement>(null);

  // края полосы затухают только там, где есть продолжение
  useEffect(() => {
    const element = nav.current;
    if (!element) return;
    const update = () => {
      const hidden = element.scrollWidth - element.clientWidth;
      element.style.setProperty('--fade-start', element.scrollLeft > 1 ? '1.5rem' : '0px');
      element.style.setProperty('--fade-end', hidden - element.scrollLeft > 1 ? '1.5rem' : '0px');
    };

    // текущий раздел — в зоне видимости, если открыли сразу по адресу
    const current = element.querySelector<HTMLElement>('[aria-current="page"]');
    if (current && element.scrollWidth > element.clientWidth) {
      element.scrollLeft = current.offsetLeft - (element.clientWidth - current.offsetWidth) / 2;
    }
    update();

    element.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    // полоса шире, когда позже появляется счётчик фото
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => update());
    for (const link of element.children) observer?.observe(link);
    return () => {
      element.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      observer?.disconnect();
    };
  }, []);

  return (
    <nav
      ref={nav}
      aria-label="Разделы свадьбы"
      className="edge-fade -mx-4 flex gap-1.5 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:sticky lg:top-6 lg:mx-0 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0 lg:py-0 lg:[mask-image:none]"
    >
      {TABS.filter((tab) => can(tab.permission)).map(({ path, label, icon: Icon }) => (
        <NavLink
          key={path}
          to={path}
          // раздел остаётся выбранным и внутри альбома и очереди проверки
          end={path !== 'gallery'}
          className="flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-medium whitespace-nowrap text-muted-foreground ring-1 ring-border/70 outline-none hover:bg-secondary/60 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring aria-[current=page]:bg-secondary aria-[current=page]:text-primary aria-[current=page]:ring-primary/30 lg:rounded-lg lg:px-3 lg:not-focus-visible:ring-0"
        >
          <Icon aria-hidden="true" className="size-4 shrink-0" />
          {label}
          {path === 'gallery' && <PendingBadge weddingId={wedding.id} />}
        </NavLink>
      ))}
    </nav>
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
      className="ml-auto rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground"
    >
      {pending}
    </span>
  );
}
