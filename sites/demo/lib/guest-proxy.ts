import { isToken } from '@wedding/site-kit';
import { DEFAULT_API_URL } from './api-status';

// Браузер гостя к API не ходит (ADR-01): страница обращается к маршрутам этого сайта, а сервер
// сайта передаёт запрос в API вместе с токеном. Токен нигде не пишется в логи.
export type GuestPath = '/guest/invitation' | '/guest/rsvp';

const MAX_BODY_BYTES = 256 * 1024;
const TIMEOUT_MS = 10_000;
// остальные статусы API гостю ни к чему: для него это «ошибка сервера»
const PASS_THROUGH = new Set([200, 400, 404, 409, 429]);

const reply = (status: number, body: BodyInit | null = null) =>
  new Response(body, {
    status,
    headers: {
      'cache-control': 'no-store',
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
  });

export interface ProxyOptions {
  fetch?: typeof fetch;
  apiUrl?: string;
}

export async function proxyGuestRequest(
  request: Request,
  path: GuestPath,
  { fetch: fetchApi = fetch, apiUrl = process.env.API_URL || DEFAULT_API_URL }: ProxyOptions = {},
): Promise<Response> {
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : null;
  // заведомо чужой запрос не доходит до API и не тратит его лимит
  if (!isToken(token)) return reply(404);

  let body: string | undefined;
  if (request.method === 'PUT') {
    body = await request.text();
    if (body.length > MAX_BODY_BYTES) return reply(400);
  }

  try {
    const upstream = await fetchApi(`${apiUrl}${path}`, {
      method: request.method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!PASS_THROUGH.has(upstream.status)) return reply(502);
    return reply(upstream.status, upstream.status === 200 ? await upstream.text() : null);
  } catch {
    return reply(502);
  }
}
