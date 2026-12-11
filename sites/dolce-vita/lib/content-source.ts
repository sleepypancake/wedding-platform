import {
  PREVIEW_KEY_HEADER,
  PREVIEW_KEY_PATTERN,
  siteContentResponseSchema,
  type SiteContentResponse,
} from '@wedding/contracts';
import { headers } from 'next/headers';
import { cache } from 'react';
import { DEFAULT_API_URL } from './api-status';
import { isId } from './gallery-proxy';
import {
  buildSiteData,
  contentMediaUrls,
  sampleSiteData,
  siteLocales,
  type SiteData,
} from './site-data';
import { weddingIdFrom } from './wedding-host';
import { siteConfig, type SiteLocale } from '@/site.config';

// Откуда сайт берёт наполнение (ADR-04 плана site-content). Браузер гостя к API не ходит:
// всё ниже выполняется на сервере сайта.

// Тег кэша ответа API — свой у каждой свадьбы: один сервер обслуживает много свадеб, и
// /api/revalidate после публикации сбрасывает только тег опубликованной (ADR-02 site-domains)
export const CONTENT_TAG = 'site-content';
export const contentTag = (weddingId: string): string => `${CONTENT_TAG}:${weddingId}`;
// Если вызов после публикации не дошёл — наполнение обновится по таймеру
export const CONTENT_REVALIDATE_SECONDS = 600;
const TIMEOUT_MS = 10_000;
const FRONTEND_KEY = 'dolce-vita';

// Образец — только по явной настройке: ни при каком сбое боевой сайт его не покажет
export const isSampleMode = (): boolean => process.env.CONTENT_SOURCE === 'fixtures';

export interface SourceOptions {
  fetch?: typeof fetch;
  apiUrl?: string;
  weddingId?: string;
}

export type Loaded =
  | { status: 'ok'; response: SiteContentResponse }
  // не опубликовано, сайт не настроен или API недоступен без удачной версии
  | { status: 'soon' };

// Последняя удачная версия на этом сервере: при сбое API гости видят её, а не заглушку
const lastGood = new Map<string, SiteContentResponse>();

// для тестов
export const forgetLastGood = (): void => lastGood.clear();

const resolveOptions = (options: SourceOptions) => ({
  fetchApi: options.fetch ?? fetch,
  apiUrl: options.apiUrl ?? (process.env.API_URL || DEFAULT_API_URL),
  weddingId: options.weddingId ?? process.env.WEDDING_ID ?? '',
});

function parse(body: unknown): SiteContentResponse | null {
  const parsed = siteContentResponseSchema.safeParse(body);
  return parsed.success && parsed.data.frontendKey === FRONTEND_KEY ? parsed.data : null;
}

// Опубликованное наполнение. Ответ API кэшируется Next с тегом CONTENT_TAG на 10 минут
// (ADR сессии 2026-12-10): страница собирается из кэша, API не дёргается на каждое открытие.
export async function loadPublished(options: SourceOptions = {}): Promise<Loaded> {
  const { fetchApi, apiUrl, weddingId } = resolveOptions(options);
  if (!isId(weddingId)) {
    console.error('[site] свадьба не известна (WEDDING_ID или адрес): наполнение не загружается');
    return { status: 'soon' };
  }

  const fallback = (reason: string): Loaded => {
    console.error(`[site] наполнение недоступно (${reason}), показана прошлая версия или заглушка`);
    const kept = lastGood.get(weddingId);
    return kept ? { status: 'ok', response: kept } : { status: 'soon' };
  };

  try {
    const response = await fetchApi(`${apiUrl}/site/${weddingId}/content`, {
      headers: { accept: 'application/json' },
      cache: 'force-cache',
      next: { revalidate: CONTENT_REVALIDATE_SECONDS, tags: [contentTag(weddingId)] },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // снято с публикации или ещё не опубликовано: прошлую версию больше не показываем
    if (response.status === 404) {
      lastGood.delete(weddingId);
      return { status: 'soon' };
    }
    if (response.status !== 200) return fallback(`статус ${response.status}`);
    const parsed = parse(await response.json());
    if (!parsed) return fallback('ответ не по схеме');
    lastGood.set(weddingId, parsed);
    return { status: 'ok', response: parsed };
  } catch {
    return fallback('нет ответа');
  }
}

export type LoadedPreview = { status: 'ok'; response: SiteContentResponse } | { status: 'expired' };

export const isPreviewKey = (key: unknown): key is string =>
  typeof key === 'string' && PREVIEW_KEY_PATTERN.test(key);

// Черновик по ключу из админки: без кэша. Ключ не пишется в логи.
export async function loadPreview(
  key: string,
  options: SourceOptions = {},
): Promise<LoadedPreview> {
  const { fetchApi, apiUrl, weddingId } = resolveOptions(options);
  if (!isId(weddingId) || !isPreviewKey(key)) return { status: 'expired' };
  try {
    const response = await fetchApi(`${apiUrl}/site/${weddingId}/preview`, {
      headers: { accept: 'application/json', [PREVIEW_KEY_HEADER]: key },
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status !== 200) return { status: 'expired' };
    const parsed = parse(await response.json());
    return parsed ? { status: 'ok', response: parsed } : { status: 'expired' };
  } catch {
    return { status: 'expired' };
  }
}

// Языки страницы: из ответа, только известные сайту; первый — основной
export const responseLocales = (response: SiteContentResponse): SiteLocale[] =>
  siteLocales(response.locales);

// Основной язык сайта, если на нём есть наполнение, иначе первый из ответа
export function mainLocaleOf(locales: readonly SiteLocale[]): SiteLocale | null {
  if (locales.includes(siteConfig.mainLocale)) return siteConfig.mainLocale;
  return locales[0] ?? null;
}

// Страница одного языка из ответа API; языка нет в наполнении — null
export function siteDataFrom(
  response: SiteContentResponse,
  locale: SiteLocale,
  mode: 'published' | 'preview',
  previewKey?: string,
): SiteData | null {
  const locales = responseLocales(response);
  const content = response.content[locale];
  if (!locales.includes(locale) || !content) return null;
  const query = previewKey ? `?key=${encodeURIComponent(previewKey)}` : '';
  return {
    ...buildSiteData({
      mode,
      locale,
      locales,
      content,
      eventDate: response.eventDate,
      timezone: response.timezone,
      mediaUrl: (id) => {
        const urls = contentMediaUrls(id);
        return { thumb: urls.thumb + query, display: urls.display + query };
      },
    }),
    ...(previewKey ? { previewKey } : {}),
  };
}

export type SitePageState =
  | { kind: 'page'; data: SiteData }
  | { kind: 'soon'; locale: SiteLocale }
  // язык есть на сайте, но у свадьбы на нём наполнения нет
  | { kind: 'missing' };

// Что показать на странице языка: образец, опубликованное или «скоро откроется»
export async function sitePageState(
  locale: SiteLocale | null,
  options: SourceOptions = {},
): Promise<SitePageState> {
  if (isSampleMode()) {
    const target = locale ?? siteConfig.mainLocale;
    return { kind: 'page', data: sampleSiteData(target) };
  }
  const loaded = await loadPublished(options);
  if (loaded.status === 'soon') return { kind: 'soon', locale: locale ?? siteConfig.mainLocale };
  const target = locale ?? mainLocaleOf(responseLocales(loaded.response));
  const data = target ? siteDataFrom(loaded.response, target, 'published') : null;
  return data ? { kind: 'page', data } : { kind: 'missing' };
}

// Свадьба запроса для страниц: WEDDING_ID или адрес сайта (proxy.ts)
export const currentWeddingId = async (): Promise<string> => weddingIdFrom(await headers()) ?? '';

// Одна загрузка на запрос: страница и её метаданные берут одно и то же
export const pageStateFor = cache(async (locale: SiteLocale | null) =>
  sitePageState(locale, { weddingId: await currentWeddingId() }),
);
