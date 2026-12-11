import { contentMediaVariantSchema, PREVIEW_KEY_HEADER } from '@wedding/contracts';
import { DEFAULT_API_URL } from './api-status';
import { isPreviewKey } from './content-source';
import { isId } from './gallery-proxy';
import { weddingIdFrom } from './wedding-host';

const TIMEOUT_MS = 15_000;
// фото — личные данные: после снятия с публикации или замены фото кэш браузера и CDN держит его
// не дольше суток, как ответ API
const PUBLISHED_CACHE = 'public, max-age=86400';

const reply = (status: number) =>
  new Response(null, { status, headers: { 'cache-control': 'no-store' } });

export interface ContentMediaOptions {
  fetch?: typeof fetch;
  apiUrl?: string;
  weddingId?: string;
}

// /content-media/<id>/<вариант>[?key=…] (ADR-07 site-content): фото наполнения через сервер
// сайта, ссылок на хранилище в странице нет. С ключом предпросмотра — черновик, без кэша.
export async function proxyContentMedia(
  request: Request,
  assetId: string,
  variant: string,
  {
    fetch: fetchApi = fetch,
    apiUrl = process.env.API_URL || DEFAULT_API_URL,
    weddingId = weddingIdFrom(request.headers) ?? '',
  }: ContentMediaOptions = {},
): Promise<Response> {
  if (!isId(weddingId) || !isId(assetId) || !contentMediaVariantSchema.safeParse(variant).success) {
    return reply(404);
  }
  const key = new URL(request.url).searchParams.get('key');
  if (key !== null && !isPreviewKey(key)) return reply(404);

  try {
    const upstream = await fetchApi(
      `${apiUrl}/site/${weddingId}/media/${assetId.toLowerCase()}/${variant}`,
      {
        headers: key ? { [PREVIEW_KEY_HEADER]: key } : {},
        cache: 'no-store',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    if (upstream.status !== 200 || !upstream.body)
      return reply(upstream.status === 404 ? 404 : 502);
    return new Response(upstream.body, {
      status: 200,
      headers: {
        'content-type': 'image/webp',
        'cache-control': key ? 'private, no-store' : PUBLISHED_CACHE,
        'x-content-type-options': 'nosniff',
      },
    });
  } catch {
    return reply(502);
  }
}
