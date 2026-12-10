import { timingSafeEqual } from 'node:crypto';

const reply = (status: number) =>
  new Response(null, { status, headers: { 'cache-control': 'no-store' } });

const sameSecret = (given: string, expected: string): boolean => {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};

// После публикации API зовёт POST /api/revalidate с секретом (ADR-04 site-content): сайт
// сбрасывает кэш ответа API. Нет секрета в настройке — маршрута как будто нет (404);
// неверный секрет — 401. Секрет в логи не пишется.
export function handleRevalidate(
  request: Request,
  revalidate: () => void,
  secret = process.env.SITE_REVALIDATE_SECRET ?? '',
): Response {
  if (secret === '') return reply(404);
  const header = request.headers.get('authorization') ?? '';
  const given = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
  if (!sameSecret(given, secret)) return reply(401);
  revalidate();
  return reply(204);
}
