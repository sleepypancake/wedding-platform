/* eslint-disable react-refresh/only-export-components -- помощники тестов */
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import type { MeResponse, MeWedding, Permission, Wedding } from '@wedding/contracts';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { vi } from 'vitest';
import { createQueryClient } from '@/query-client';
import { AppRoutes } from '@/routes';

export const WEDDING_ID = '00000000-0000-4000-8000-000000000001';

// как в API (apps/api/src/modules/access/role-permissions.ts)
const PLANNER: Permission[] = [
  'wedding.view',
  'settings.edit',
  'content.edit',
  'guests.view',
  'guests.edit',
  'invitations.manage',
  'gallery.manage',
  'site.publish',
];
const COUPLE: Permission[] = [...PLANNER, 'members.manage'];
const ADMIN: Permission[] = [...COUPLE, 'members.invite', 'wedding.manage'];

export const weddingAs = (role: MeWedding['role']): MeWedding => ({
  id: WEDDING_ID,
  name: 'Тестовая свадьба',
  slug: 'test-wedding',
  status: 'DRAFT',
  role,
  permissions: { PLANNER, COUPLE, PLATFORM_ADMIN: ADMIN }[role],
});

export const meAs = (role: MeWedding['role']): MeResponse => ({
  email: 'test-user@example.test',
  isPlatformAdmin: role === 'PLATFORM_ADMIN',
  weddings: [weddingAs(role)],
});

export const defaultWedding: Wedding = {
  id: WEDDING_ID,
  name: 'Тестовая свадьба',
  slug: 'test-wedding',
  status: 'DRAFT',
  eventDate: null,
  timezone: 'Europe/Moscow',
  rsvpDeadline: null,
  siteUrl: 'https://wedding.example.test',
  languages: ['ru'],
  siteFrontendKey: null,
};

export type Reply = () => Response | Promise<Response>;

export const json =
  (body: unknown, status = 200): Reply =>
  () =>
    Response.json(body, { status });
export const noContent: Reply = () => new Response(null, { status: 204 });
export const failure = (status: number) => json({ statusCode: status }, status);
export const unreachable: Reply = () => Promise.reject(new TypeError('fetch failed'));
export const never: Reply = () => new Promise<Response>(() => {});

// Заглушка API: ответ по «МЕТОД путь»
export function stubApi(replies: Record<string, Reply>) {
  const requests: Request[] = [];
  const handlers: Record<string, Reply> = {
    'GET /api/health': json({ status: 'ok' }),
    // счётчик проверки фото на вкладке «Фото» есть на каждой странице свадьбы
    [`GET /api/weddings/${WEDDING_ID}/albums`]: json([]),
    // языки свадьбы нужны окнам семьи; одного языка достаточно, чтобы выбора не было
    [`GET /api/weddings/${WEDDING_ID}`]: json(defaultWedding),
    // блок «Адреса» в разделе «Сайт»
    [`GET /api/weddings/${WEDDING_ID}/website/domains`]: json({
      domains: [],
      baseDomain: 'example.test',
      dnsTarget: { cname: 'example.test', addresses: [] },
    }),
    ...replies,
  };

  vi.stubGlobal(
    'fetch',
    vi.fn(async (request: Request) => {
      requests.push(request.clone());
      const key = `${request.method} ${new URL(request.url).pathname}`;
      const reply = handlers[key];
      if (!reply) throw new Error(`Неожиданный запрос: ${key}`);
      return reply();
    }),
  );

  // тело последнего запроса с этим ключом
  const sent = async (key: string): Promise<unknown> => {
    const request = requests.findLast(
      (item) => `${item.method} ${new URL(item.url).pathname}` === key,
    );
    return request?.clone().json();
  };

  return { requests, handlers, sent };
}

function Location() {
  return <span data-testid="location">{useLocation().pathname}</span>;
}

export function renderAt(path: string, extra?: ReactNode) {
  const queryClient = createQueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
        <Location />
        {extra}
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return queryClient;
}

export const location = () => screen.getByTestId('location').textContent;
