import { isToken } from '@wedding/site-kit';
import { DEFAULT_API_URL } from './api-status';
import { WEDDING_HEADER, weddingIdFrom } from './wedding-host';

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

// Тело как текст; null — оно длиннее лимита (в байтах). Поток обрывается на первом лишнем куске.
async function readLimited(request: Request, limit: number): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return '';

  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }

  return new TextDecoder().decode(Buffer.concat(chunks));
}

export interface ProxyOptions {
  fetch?: typeof fetch;
  apiUrl?: string;
  // свадьба адреса; по умолчанию — из WEDDING_ID или заголовка от proxy.ts
  weddingId?: string | null;
}

export async function proxyGuestRequest(
  request: Request,
  path: GuestPath,
  {
    fetch: fetchApi = fetch,
    apiUrl = process.env.API_URL || DEFAULT_API_URL,
    weddingId = weddingIdFrom(request.headers),
  }: ProxyOptions = {},
): Promise<Response> {
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : null;
  // заведомо чужой запрос не доходит до API и не тратит его лимит
  if (!isToken(token)) return reply(404);

  let body: string | undefined;
  if (request.method === 'PUT') {
    // большое тело отклоняется, не читаясь целиком: сначала заявленный размер, потом поток
    const declared = Number(request.headers.get('content-length') ?? 0);
    if (declared > MAX_BODY_BYTES) return reply(400);
    const text = await readLimited(request, MAX_BODY_BYTES);
    if (text === null) return reply(400);
    body = text;
  }

  try {
    const upstream = await fetchApi(`${apiUrl}${path}`, {
      method: request.method,
      headers: {
        authorization: `Bearer ${token}`,
        // API сверит свадьбу токена со свадьбой адреса (ADR-02 плана site-domains)
        ...(weddingId ? { [WEDDING_HEADER]: weddingId } : {}),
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
