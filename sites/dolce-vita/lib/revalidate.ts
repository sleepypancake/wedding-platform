import { timingSafeEqual } from 'node:crypto';
import { revalidateRequestSchema } from '@wedding/contracts';
import { fixedWeddingId } from './wedding-host';

const reply = (status: number) =>
  new Response(null, { status, headers: { 'cache-control': 'no-store' } });

const sameSecret = (given: string, expected: string): boolean => {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};

// тело маленькое: { weddingId }
const BODY_LIMIT = 1024;

async function weddingOf(request: Request): Promise<string | null> {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared <= BODY_LIMIT) {
    try {
      const text = await request.text();
      if (text.length <= BODY_LIMIT && text !== '') {
        const parsed = revalidateRequestSchema.safeParse(JSON.parse(text));
        if (parsed.success) return parsed.data.weddingId.toLowerCase();
      }
    } catch {
      // не JSON — как будто тела нет
    }
  }
  // сайт одной свадьбы (WEDDING_ID) сбрасывает её кэш и без тела
  return fixedWeddingId()?.toLowerCase() ?? null;
}

// После публикации API зовёт POST /api/revalidate с секретом и id свадьбы в теле (ADR-04
// site-content, ADR-02 site-domains): сайт сбрасывает кэш ответа API только этой свадьбы.
// Нет секрета в настройке — маршрута как будто нет (404); неверный секрет — 401; свадьба не
// названа — 400. Секрет в логи не пишется.
export async function handleRevalidate(
  request: Request,
  revalidate: (weddingId: string) => void,
  secret = process.env.SITE_REVALIDATE_SECRET ?? '',
): Promise<Response> {
  if (secret === '') return reply(404);
  const header = request.headers.get('authorization') ?? '';
  const given = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
  if (!sameSecret(given, secret)) return reply(401);
  const weddingId = await weddingOf(request);
  if (!weddingId) return reply(400);
  revalidate(weddingId);
  return reply(204);
}
