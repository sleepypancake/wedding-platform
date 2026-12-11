import { SITE_WEDDING_HEADER, siteResolveSchema, type SiteResolve } from '@wedding/contracts';
import { DEFAULT_API_URL } from './api-status';
import { isId } from './gallery-proxy';

// Один сервер dolce-vita на все свадьбы (ADR-02 плана site-domains): свадьба — по адресу, на
// который пришёл гость. Сервер спрашивает API `GET /site/resolve` и кэширует ответ у себя.
// Задан WEDDING_ID — сервер обслуживает одну свадьбу, как раньше (разработка, e2e, демо).

export const FRONTEND_KEY = 'dolce-vita';
// найденный адрес помнится 5 минут, неизвестный — минуту (ADR-02)
export const KNOWN_TTL_MS = 5 * 60 * 1000;
export const UNKNOWN_TTL_MS = 60 * 1000;
// предел записей кэша: поток выдуманных адресов не съест память
export const CACHE_LIMIT = 1000;
const TIMEOUT_MS = 5_000;

// Заголовок, которым прокси сайта передаёт свадьбу адреса страницам и маршрутам. Тот же
// заголовок уходит в API с токеном гостя. Пришедший от браузера — всегда отбрасывается.
export const WEDDING_HEADER = SITE_WEDDING_HEADER;

// Свадьба одной настройкой: WEDDING_ID
export const fixedWeddingId = (): string | null => {
  const id = process.env.WEDDING_ID ?? '';
  return id === '' ? null : id;
};

// Адрес запроса: Host; X-Forwarded-Host — только за своим прокси (TRUST_PROXY=true), иначе
// подделанный заголовок выбирал бы свадьбу
export function requestHost(
  headers: Headers,
  trustProxy = process.env.TRUST_PROXY === 'true',
): string | null {
  const forwarded = trustProxy ? headers.get('x-forwarded-host')?.split(',')[0]?.trim() : '';
  const host = forwarded || headers.get('host') || '';
  const value = host.trim().toLowerCase();
  return value === '' ? null : value;
}

export type Resolved =
  | { status: 'found'; site: SiteResolve }
  | { status: 'unknown' }
  // API недоступен, а в кэше ничего нет
  | { status: 'unavailable' };

interface CacheEntry {
  value: Resolved;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();

// для тестов
export const forgetResolved = (): void => cache.clear();

export interface ResolveOptions {
  fetch?: typeof fetch;
  apiUrl?: string;
  now?: () => number;
}

function remember(host: string, value: Resolved, now: number): void {
  cache.delete(host);
  if (cache.size >= CACHE_LIMIT) {
    // самая старая запись — первая в порядке добавления
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  const ttl = value.status === 'found' ? KNOWN_TTL_MS : UNKNOWN_TTL_MS;
  cache.set(host, { value, expiresAt: now + ttl });
}

// Свадьба по адресу. Сбой API не стирает знание: устаревшая запись лучше страницы ошибки.
export async function resolveHost(host: string, options: ResolveOptions = {}): Promise<Resolved> {
  const fetchApi = options.fetch ?? fetch;
  const apiUrl = options.apiUrl ?? (process.env.API_URL || DEFAULT_API_URL);
  const now = (options.now ?? Date.now)();

  const cached = cache.get(host);
  if (cached && cached.expiresAt > now) return cached.value;

  try {
    const query = new URLSearchParams({ host, frontendKey: FRONTEND_KEY });
    const response = await fetchApi(`${apiUrl}/site/resolve?${query}`, {
      headers: { accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 404) {
      const value: Resolved = { status: 'unknown' };
      remember(host, value, now);
      return value;
    }
    if (response.status === 200) {
      const parsed = siteResolveSchema.safeParse(await response.json());
      if (parsed.success && parsed.data.frontendKey === FRONTEND_KEY) {
        const value: Resolved = { status: 'found', site: parsed.data };
        remember(host, value, now);
        return value;
      }
    }
    console.error(`[site] адрес не распознан: ответ API ${response.status}`);
  } catch {
    console.error('[site] API не ответил на вопрос, чей это адрес');
  }
  return cached?.value ?? { status: 'unavailable' };
}

export type SiteRoute =
  // показать сайт свадьбы; null — свадьбу знает WEDDING_ID (или образец текстов)
  | { kind: 'show'; weddingId: string | null }
  // неосновной адрес: 308 на основной с тем же путём и параметрами
  | { kind: 'redirect'; location: string }
  | { kind: 'not-found' }
  | { kind: 'unavailable' };

export interface RouteOptions extends ResolveOptions {
  fixedWedding?: string | null;
  sample?: boolean;
  trustProxy?: boolean;
}

// Что делать с запросом гостя (ADR-02): единственное место этого решения, его вызывает proxy.ts
export async function routeSiteRequest(
  url: URL,
  headers: Headers,
  options: RouteOptions = {},
): Promise<SiteRoute> {
  const fixed = options.fixedWedding === undefined ? fixedWeddingId() : options.fixedWedding;
  const sample = options.sample ?? process.env.CONTENT_SOURCE === 'fixtures';
  if (fixed !== null || sample) return { kind: 'show', weddingId: null };

  const host = requestHost(headers, options.trustProxy);
  if (!host) return { kind: 'not-found' };
  const resolved = await resolveHost(host, options);
  if (resolved.status === 'unknown') return { kind: 'not-found' };
  if (resolved.status === 'unavailable') return { kind: 'unavailable' };

  const { site } = resolved;
  if (!site.isPrimary) {
    // фрагмент #<токен> браузер переносит сам: на сервер он не приходит
    return { kind: 'redirect', location: `${site.primaryUrl}${url.pathname}${url.search}` };
  }
  return { kind: 'show', weddingId: site.weddingId };
}

// Свадьба текущего запроса для страниц и маршрутов: WEDDING_ID или заголовок от proxy.ts
export function weddingIdFrom(headers: Headers): string | null {
  const fixed = fixedWeddingId();
  if (fixed !== null) return isId(fixed) ? fixed : null;
  const id = headers.get(WEDDING_HEADER) ?? '';
  return isId(id) ? id.toLowerCase() : null;
}
