import { z } from 'zod';
import { localeSchema } from '../locale.js';
import { dolceVitaSchema } from './dolce-vita.js';
import type { SiteSchema } from './fields.js';

// Реестр дизайнов сайта (ADR-02): frontendKey сайта свадьбы проверяется по нему
export const SITE_SCHEMAS = {
  'dolce-vita': dolceVitaSchema,
} as const satisfies Record<string, SiteSchema>;

export type FrontendKey = keyof typeof SITE_SCHEMAS;
export const FRONTEND_KEYS = Object.keys(SITE_SCHEMAS) as [FrontendKey, ...FrontendKey[]];
export const frontendKeySchema = z.enum(FRONTEND_KEYS);

export const isFrontendKey = (value: string): value is FrontendKey =>
  Object.hasOwn(SITE_SCHEMAS, value);

export const siteSchemaOf = (frontendKey: string): SiteSchema | null =>
  isFrontendKey(frontendKey) ? SITE_SCHEMAS[frontendKey] : null;

// Единственная страница сайта (ADR-02)
export const SITE_PAGE_KEY = 'home';

// ключ предпросмотра живёт 15 минут (ADR-04)
export const PREVIEW_KEY_TTL_MS = 15 * 60 * 1000;
// заголовок, в котором сервер сайта передаёт ключ предпросмотра
export const PREVIEW_KEY_HEADER = 'x-preview-key';
// <срок в секундах>.<подпись>: свадьба входит в подпись, в самом ключе её нет
export const PREVIEW_KEY_PATTERN = /^\d{1,12}\.[A-Za-z0-9_-]{43}$/;

// фото наполнения на свадьбу: черновики, снимки и брошенные загрузки вместе
export const CONTENT_MEDIA_PER_WEDDING_LIMIT = 300;

// варианты фото наполнения, которые сайт может показать (оригинал — никогда)
export const CONTENT_MEDIA_VARIANTS = ['thumb', 'display'] as const;
export const contentMediaVariantSchema = z.enum(CONTENT_MEDIA_VARIANTS);
export type ContentMediaVariant = z.infer<typeof contentMediaVariantSchema>;

export const websiteStatusSchema = z.enum(['DRAFT', 'PUBLISHED', 'UNPUBLISHED']);
export type WebsiteStatus = z.infer<typeof websiteStatusSchema>;

const jsonObject = z.record(z.string(), z.unknown());

export const websiteSectionSchema = z.object({
  key: z.string(),
  // версия для защиты от одновременных правок (ADR-03)
  version: z.number().int(),
  content: jsonObject,
  translations: z.record(z.string(), jsonObject),
  updatedAt: z.iso.datetime({ offset: true }).nullable(),
});

export const websiteSchema = z.object({
  id: z.guid(),
  frontendKey: z.string(),
  status: websiteStatusSchema,
  // языки свадьбы, первый — основной
  languages: z.array(localeSchema),
  siteUrl: z.string().nullable(),
  lastPublishedAt: z.iso.datetime({ offset: true }).nullable(),
  publicationCount: z.number().int(),
  hasUnpublishedChanges: z.boolean(),
  sections: z.array(websiteSectionSchema),
});

export const createWebsiteRequestSchema = z.object({ frontendKey: frontendKeySchema });

// Сохранение раздела целиком: части без языка и тексты всех языков
export const saveSectionRequestSchema = z.object({
  version: z.number().int().min(0),
  content: jsonObject,
  translations: z.record(z.string(), jsonObject),
});

export const publishIssueSchema = z.object({
  section: z.string(),
  sectionLabel: z.string(),
  item: z.number().int().optional(),
  itemId: z.string().optional(),
  field: z.string().optional(),
  fieldLabel: z.string(),
  locale: z.string().optional(),
});

// тело ответа 422 на публикацию
export const publishRejectedSchema = z.object({
  message: z.string(),
  issues: z.array(publishIssueSchema),
});

export const previewKeySchema = z.object({
  key: z.string(),
  expiresAt: z.iso.datetime({ offset: true }),
  // адрес предпросмотра на сайте свадьбы; null — адрес сайта не задан
  url: z.string().nullable(),
});

export const contentMediaSchema = z.object({
  id: z.guid(),
  width: z.number().int(),
  height: z.number().int(),
});

// Наполнение для сервера сайта: опубликованное или черновик предпросмотра (ADR-04)
export const siteContentResponseSchema = z.object({
  frontendKey: z.string(),
  // языки, на которых наполнение есть; первый — основной
  locales: z.array(localeSchema).min(1),
  eventDate: z.iso.datetime({ offset: true }).nullable(),
  timezone: z.string(),
  publishedAt: z.iso.datetime({ offset: true }).nullable(),
  // по языкам: форма resolveContent
  content: z.record(z.string(), z.record(z.string(), z.record(z.string(), z.unknown()))),
});

export type WebsiteSection = z.infer<typeof websiteSectionSchema>;
export type Website = z.infer<typeof websiteSchema>;
export type CreateWebsiteRequest = z.infer<typeof createWebsiteRequestSchema>;
export type SaveSectionRequest = z.infer<typeof saveSectionRequestSchema>;
export type PublishRejected = z.infer<typeof publishRejectedSchema>;
export type PreviewKey = z.infer<typeof previewKeySchema>;
export type ContentMedia = z.infer<typeof contentMediaSchema>;
export type SiteContentResponse = z.infer<typeof siteContentResponseSchema>;
