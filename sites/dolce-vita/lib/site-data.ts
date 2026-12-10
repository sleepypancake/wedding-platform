import {
  collectMediaIds,
  dolceVitaSchema,
  resolveContent,
  resolvedContentSchema,
  type DolceVitaContent,
  type SectionDraft,
} from '@wedding/contracts';
import {
  DEFAULT_SAMPLE,
  FIXTURE_EVENT,
  FIXTURE_MEDIA,
  fixtureSections,
  type FixtureSample,
} from '@/content/fixtures';
import { siteConfig, type SiteLocale } from '@/site.config';

// Откуда наполнение страницы: опубликованный снимок, черновик по ключу или образец (ADR-04)
export type SiteMode = 'published' | 'preview' | 'sample';

export interface MediaUrls {
  thumb: string;
  display: string;
}

// Всё, что нужно странице на одном языке. Только данные: передаётся и в клиентские компоненты.
export interface SiteData {
  mode: SiteMode;
  locale: SiteLocale;
  // языки, на которых есть наполнение; первый — основной
  locales: SiteLocale[];
  content: DolceVitaContent;
  // начало праздника (ISO) и часовой пояс места; нет даты — нет даты и отсчёта на странице
  eventDate: string | null;
  timezone: string;
  // адреса фото наполнения на этом сайте, по id
  media: Record<string, MediaUrls>;
  // предпросмотр: ключ из админки, чтобы ссылки языков вели на тот же черновик
  previewKey?: string;
}

const parseContent = (value: unknown): DolceVitaContent =>
  resolvedContentSchema(dolceVitaSchema).parse(value) as DolceVitaContent;

// Фото опубликованного наполнения идут через сервер сайта (ADR-07)
export const contentMediaUrls = (id: string): MediaUrls => ({
  thumb: `/content-media/${id}/thumb`,
  display: `/content-media/${id}/display`,
});

// Языки сайта, на которых есть наполнение, в порядке свадьбы
export function siteLocales(available: readonly string[]): SiteLocale[] {
  const known = siteConfig.locales as readonly string[];
  return available.filter((locale): locale is SiteLocale => known.includes(locale));
}

export function buildSiteData(options: {
  mode: SiteMode;
  locale: SiteLocale;
  locales: SiteLocale[];
  content: unknown;
  eventDate: string | null;
  timezone: string;
  mediaUrl: (id: string) => MediaUrls | null;
}): SiteData {
  const content = parseContent(options.content);
  const media: Record<string, MediaUrls> = {};
  // те же поля фото, что в схеме: из наполнения одного языка
  const ids = collectMediaIds(dolceVitaSchema, {
    dressCode: { content: content.dressCode },
    location: { content: { points: content.location.points } },
  });
  for (const id of ids) {
    const urls = options.mediaUrl(id);
    if (urls) media[id] = urls;
  }
  return {
    mode: options.mode,
    locale: options.locale,
    locales: options.locales,
    content,
    eventDate: options.eventDate,
    timezone: options.timezone,
    media,
  };
}

// Образец (ADR-06): тот же путь, что у снимка — форма хранения → наполнение языка
export function sampleSiteData(
  locale: SiteLocale,
  sample: FixtureSample = DEFAULT_SAMPLE,
): SiteData {
  const sections: Record<string, SectionDraft> = fixtureSections(sample);
  return buildSiteData({
    mode: 'sample',
    locale,
    locales: [...siteConfig.locales],
    content: resolveContent(dolceVitaSchema, sections, locale),
    eventDate: FIXTURE_EVENT.eventDate,
    timezone: FIXTURE_EVENT.timezone,
    mediaUrl: (id) => {
      const src = FIXTURE_MEDIA[id];
      return src ? { thumb: src, display: src } : null;
    },
  });
}
