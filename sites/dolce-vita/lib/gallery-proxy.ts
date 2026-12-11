import { ALBUM_ACCESS_HEADER, UPLOAD_MAX_BYTES } from '@wedding/contracts';
import { isToken } from '@wedding/site-kit';
import { DEFAULT_API_URL } from './api-status';
import { WEDDING_HEADER, weddingIdFrom } from './wedding-host';

// Как и страница приглашения, галерея не ходит в API из браузера (ADR-01, ADR-03): сервер сайта
// передаёт запрос дальше и возвращает только то, что гостю нужно. Токены в логи не пишутся.
const JSON_BODY_LIMIT = 4 * 1024;
const TIMEOUT_MS = 15_000;
// загрузка файла идёт дольше обычного запроса
const UPLOAD_TIMEOUT_MS = 60_000;
const JSON_STATUSES = new Set([200, 400, 404, 409, 429]);
const UPLOAD_STATUSES = new Set([201, 400, 404, 409, 413, 422, 429]);
// идентификатор в адресе: UUID, а не произвольная строка (ничего лишнего в путь API не попадает)
const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// отметка доступа: base64url с точкой-разделителем
const ACCESS_PATTERN = /^[A-Za-z0-9_.-]{1,512}$/;

export const isId = (value: string): boolean => ID_PATTERN.test(value);

const reply = (status: number, body: BodyInit | null = null, contentType = 'application/json') =>
  new Response(body, {
    status,
    headers: {
      'cache-control': 'no-store',
      ...(body ? { 'content-type': contentType } : {}),
    },
  });

// Тело целиком; null — оно длиннее лимита. Поток обрывается на первом лишнем куске.
async function readLimited(request: Request, limit: number): Promise<Buffer | null> {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > limit) return null;
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);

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
  return Buffer.concat(chunks);
}

export interface GalleryProxyOptions {
  fetch?: typeof fetch;
  apiUrl?: string;
  // свадьба адреса; по умолчанию — из WEDDING_ID или заголовка от proxy.ts
  weddingId?: string | null;
}

export interface GalleryRoute {
  // путь в API
  path: string;
  method: 'GET' | 'POST' | 'DELETE';
  // required — без правильного токена запрос не уходит; optional — токен передаётся, если он есть
  token: 'required' | 'optional' | 'none';
  // переслать отметку доступа к альбому
  albumAccess?: boolean;
  // JSON из запроса или файл как есть
  body?: 'json' | 'file';
}

export async function proxyGalleryRequest(
  request: Request,
  route: GalleryRoute,
  {
    fetch: fetchApi = fetch,
    apiUrl = process.env.API_URL || DEFAULT_API_URL,
    weddingId = weddingIdFrom(request.headers),
  }: GalleryProxyOptions = {},
): Promise<Response> {
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : null;
  if (route.token === 'required' && !isToken(token)) return reply(404);
  // испорченный токен и в необязательном случае не уходит в API: как гость без токена
  const validToken = isToken(token) ? token : null;

  const headers: Record<string, string> = {};
  if (route.token !== 'none' && validToken) {
    headers.authorization = `Bearer ${validToken}`;
    // токен другой свадьбы на этом адресе не подходит (ADR-02 плана site-domains)
    if (weddingId) headers[WEDDING_HEADER] = weddingId;
  }
  if (route.albumAccess) {
    const access = request.headers.get(ALBUM_ACCESS_HEADER);
    if (access && ACCESS_PATTERN.test(access)) headers[ALBUM_ACCESS_HEADER] = access;
  }

  let body: Buffer | undefined;
  if (route.body === 'json') {
    const read = await readLimited(request, JSON_BODY_LIMIT);
    if (read === null) return reply(400);
    body = read;
    headers['content-type'] = 'application/json';
  } else if (route.body === 'file') {
    const read = await readLimited(request, UPLOAD_MAX_BYTES);
    if (read === null) return reply(413);
    body = read;
    headers['content-type'] = request.headers.get('content-type') ?? 'application/octet-stream';
  }

  const allowed = route.body === 'file' ? UPLOAD_STATUSES : JSON_STATUSES;
  try {
    const upstream = await fetchApi(`${apiUrl}${route.path}`, {
      method: route.method,
      headers,
      body: body ? new Uint8Array(body) : undefined,
      signal: AbortSignal.timeout(route.body === 'file' ? UPLOAD_TIMEOUT_MS : TIMEOUT_MS),
    });

    if (upstream.status === 204) return reply(204);
    if (!allowed.has(upstream.status)) return reply(502);
    // подробности ошибок гостю не нужны: тело отдаётся только при успехе
    const ok = upstream.status === 200 || upstream.status === 201;
    return reply(upstream.status, ok ? await upstream.text() : null);
  } catch {
    return reply(502);
  }
}

// Файлы галереи (/media/…): подписанные ссылки API открываются через этот же сайт, чтобы адрес
// API не попадал в браузер гостя. Проверку подписи делает API.
export async function proxyMedia(
  request: Request,
  segments: string[],
  {
    fetch: fetchApi = fetch,
    apiUrl = process.env.API_URL || DEFAULT_API_URL,
  }: GalleryProxyOptions = {},
): Promise<Response> {
  if (
    segments.length === 0 ||
    segments.some((part) => !/^[A-Za-z0-9._-]+$/.test(part) || part === '..' || part === '.')
  ) {
    return reply(404);
  }
  const search = new URL(request.url).search;

  try {
    const upstream = await fetchApi(`${apiUrl}/media/${segments.join('/')}${search}`, {
      method: 'GET',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (upstream.status !== 200 || !upstream.body)
      return reply(upstream.status === 404 ? 404 : 502);

    return new Response(upstream.body, {
      status: 200,
      headers: {
        'content-type': upstream.headers.get('content-type') ?? 'application/octet-stream',
        // кэш браузера не должен жить дольше ссылки, а срок ссылки задаёт API
        'cache-control': upstream.headers.get('cache-control') ?? 'private, max-age=300',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch {
    return reply(502);
  }
}
