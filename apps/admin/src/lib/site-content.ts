import {
  type ContentMedia,
  isEmptyValue,
  isLocalized,
  isRepeat,
  sectionDraftSchema,
  type Field,
  type LeafField,
  type PublishIssue,
  type RepeatField,
  type SectionContent,
  type SectionDraft,
  type SectionSchema,
  type SectionTexts,
  type SiteSchema,
  type Website,
  type WebsiteSection,
} from '@wedding/contracts';
import {
  classifyGalleryStatus,
  xhrTransport,
  type GalleryFailure,
  type GalleryResult,
  type UploadTransport,
} from '@wedding/site-kit';

// Редактор наполнения сайта (ADR-05 плана site-content): форма строится по схеме дизайна,
// черновик раздела хранится в форме хранения API (ADR-02) — части без языка и тексты по языкам.

export type Item = { id: string } & Record<string, unknown>;

export const sectionDraftOf = (section: WebsiteSection | undefined): SectionDraft => ({
  content: structuredClone(section?.content ?? {}),
  translations: structuredClone(section?.translations ?? {}),
});

// Есть ли несохранённое: сравнение после «нормализации» пустых значений не нужно — черновик
// меняется только редактором, поэтому достаточно сравнить JSON
export const isSameDraft = (a: SectionDraft, b: SectionDraft): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

export const itemsOf = (draft: SectionDraft, field: RepeatField): Item[] =>
  ((draft.content[field.key] as Item[] | undefined) ?? []).filter(
    (item): item is Item => typeof item?.id === 'string',
  );

const textsOf = (draft: SectionDraft, locale: string): SectionTexts =>
  (draft.translations[locale] ?? {}) as SectionTexts;

const itemTexts = (
  draft: SectionDraft,
  field: RepeatField,
  locale: string,
  id: string,
): Record<string, unknown> =>
  ((textsOf(draft, locale)[field.key] as Record<string, Record<string, unknown>> | undefined) ??
    {})[id] ?? {};

// Значение поля раздела (не в блоке): текст — на языке, остальное — общее
export function fieldValue(draft: SectionDraft, field: LeafField, locale: string): unknown {
  return isLocalized(field) ? textsOf(draft, locale)[field.key] : draft.content[field.key];
}

export function itemValue(
  draft: SectionDraft,
  repeat: RepeatField,
  item: Item,
  field: LeafField,
  locale: string,
): unknown {
  return isLocalized(field)
    ? itemTexts(draft, repeat, locale, item.id)[field.key]
    : item[field.key];
}

const withTexts = (
  draft: SectionDraft,
  locale: string,
  update: (texts: SectionTexts) => SectionTexts,
): SectionDraft => ({
  ...draft,
  translations: { ...draft.translations, [locale]: update({ ...textsOf(draft, locale) }) },
});

export function setFieldValue(
  draft: SectionDraft,
  field: LeafField,
  locale: string,
  value: unknown,
): SectionDraft {
  if (isLocalized(field))
    return withTexts(draft, locale, (texts) => ({ ...texts, [field.key]: value }));
  return { ...draft, content: { ...draft.content, [field.key]: value } };
}

export function setItemValue(
  draft: SectionDraft,
  repeat: RepeatField,
  itemId: string,
  field: LeafField,
  locale: string,
  value: unknown,
): SectionDraft {
  if (isLocalized(field)) {
    return withTexts(draft, locale, (texts) => {
      const byId = { ...((texts[repeat.key] as Record<string, Record<string, unknown>>) ?? {}) };
      byId[itemId] = { ...(byId[itemId] ?? {}), [field.key]: value };
      return { ...texts, [repeat.key]: byId };
    });
  }
  const items = itemsOf(draft, repeat).map((item) =>
    item.id === itemId ? { ...item, [field.key]: value } : item,
  );
  return { ...draft, content: { ...draft.content, [repeat.key]: items } };
}

// Пустой блок: у общих полей — пустые значения своего вида
export function emptyItem(repeat: RepeatField, id: string = crypto.randomUUID()): Item {
  const item: Item = { id };
  for (const field of repeat.fields) {
    if (isLocalized(field)) continue;
    item[field.key] =
      field.kind === 'images' ? [] : field.kind === 'choice' || field.kind === 'image' ? null : '';
  }
  return item;
}

export function addItem(
  draft: SectionDraft,
  repeat: RepeatField,
  item = emptyItem(repeat),
): SectionDraft {
  return {
    ...draft,
    content: { ...draft.content, [repeat.key]: [...itemsOf(draft, repeat), item] },
  };
}

// Удаление блока убирает и его тексты на всех языках: иначе API отклонит черновик
export function removeItem(draft: SectionDraft, repeat: RepeatField, itemId: string): SectionDraft {
  const translations: SectionDraft['translations'] = {};
  for (const [locale, texts] of Object.entries(draft.translations)) {
    const byId = { ...((texts?.[repeat.key] as Record<string, unknown> | undefined) ?? {}) };
    delete byId[itemId];
    translations[locale] = { ...texts, [repeat.key]: byId };
  }
  return {
    content: {
      ...draft.content,
      [repeat.key]: itemsOf(draft, repeat).filter((item) => item.id !== itemId),
    },
    translations,
  };
}

// Перестановка: на место `to` (выше/ниже — соседнее место, перетаскивание — любое)
export function moveItem(
  draft: SectionDraft,
  repeat: RepeatField,
  from: number,
  to: number,
): SectionDraft {
  const items = [...itemsOf(draft, repeat)];
  if (from < 0 || from >= items.length || to < 0 || to >= items.length || from === to) return draft;
  const [moved] = items.splice(from, 1);
  items.splice(to, 0, moved!);
  return { ...draft, content: { ...draft.content, [repeat.key]: items } };
}

// Краткий вид блока: «16:00 · Церемония»; пусто — «Событие 3»
export function itemSummary(
  draft: SectionDraft,
  repeat: RepeatField,
  item: Item,
  index: number,
  locale: string,
  fallbackLocale: string,
): string {
  const parts = repeat.summary
    .map((key) => repeat.fields.find((field) => field.key === key))
    .filter((field): field is LeafField => field !== undefined)
    .map((field) => {
      const own = itemValue(draft, repeat, item, field, locale);
      const value = isEmptyValue(own) ? itemValue(draft, repeat, item, field, fallbackLocale) : own;
      return typeof value === 'string' ? value.trim().split('\n')[0]!.slice(0, 60) : '';
    })
    .filter(Boolean);
  if (parts.length > 0) return parts.join(' · ');
  const label = repeat.itemLabel.charAt(0).toUpperCase() + repeat.itemLabel.slice(1);
  return `${label} ${index + 1}`;
}

// «Нет перевода»: у блока есть текст на основном языке, а на этом языке текстов нет вовсе
export function lacksTranslation(
  draft: SectionDraft,
  repeat: RepeatField,
  item: Item,
  locale: string,
  mainLocale: string,
): boolean {
  if (locale === mainLocale) return false;
  const localized = repeat.fields.filter(isLocalized);
  const filled = (lang: string) =>
    localized.some((field) => !isEmptyValue(itemValue(draft, repeat, item, field, lang)));
  return localized.length > 0 && filled(mainLocale) && !filled(locale);
}

// «Расписание · 6 событий» — для списка разделов
export function sectionSummary(section: SectionSchema, draft: SectionDraft): string {
  const repeat = section.fields.find(isRepeat);
  if (repeat) return `${repeat.label}: ${itemsOf(draft, repeat).length} из ${repeat.max}`;
  const filled = section.fields.filter((field) => {
    if (isRepeat(field)) return false;
    if (isLocalized(field)) {
      return Object.values(draft.translations).some((texts) => !isEmptyValue(texts?.[field.key]));
    }
    return !isEmptyValue(draft.content[field.key]);
  }).length;
  return filled === 0 ? 'Не заполнено' : `Заполнено полей: ${filled} из ${section.fields.length}`;
}

// Символов в строке — как их считает API (длина строки JavaScript)
export const charCount = (value: unknown): number => (typeof value === 'string' ? value.length : 0);

export const sectionOf = (schema: SiteSchema, key: string): SectionSchema | undefined =>
  schema.sections.find((section) => section.key === key);

export const fieldOf = (section: SectionSchema, key: string): Field | undefined =>
  section.fields.find((field) => field.key === key);

// Языки редактора: языки свадьбы, у которых в дизайне есть подписи; первый — основной
export const editorLocales = (website: Website, schema: SiteSchema): string[] =>
  website.languages.filter((locale) => schema.locales.includes(locale));

// Строка состояния публикации
export function publishStateText(website: Website): string {
  if (website.status !== 'PUBLISHED') {
    return website.status === 'UNPUBLISHED' ? 'Снят с публикации' : 'Не опубликован';
  }
  if (website.hasUnpublishedChanges) return 'Есть неопубликованные изменения';
  return website.lastPublishedAt
    ? `Опубликован ${new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long' }).format(new Date(website.lastPublishedAt))}`
    : 'Опубликован';
}

const LOCALE_NAMES: Record<string, string> = { ru: 'русский', en: 'английский', hy: 'армянский' };
export const localeName = (code: string): string => LOCALE_NAMES[code] ?? code;

// «Расписание · событие 3 · Название · армянский»
export function issueText(issue: PublishIssue): string {
  return [
    issue.sectionLabel,
    issue.item === undefined ? null : `блок ${issue.item}`,
    issue.fieldLabel,
    issue.locale ? localeName(issue.locale) : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export type { SectionContent };

// ---------- фото наполнения (ADR-07) ----------

export const SITE_UPLOAD_ERRORS: Record<GalleryFailure, string> = {
  'not-found': 'Сайт не найден. Обновите страницу',
  conflict: 'Достигнут предел фото сайта',
  'too-large': 'Файл больше 20 МБ',
  unsupported: 'Подходят только JPEG, PNG и WebP, не больше 50 мегапикселей',
  rejected: 'Файл не принят',
  'rate-limited': 'Слишком много попыток. Попробуйте позже',
  'network-error': 'Нет связи с API. Попробуйте ещё раз',
  'server-error': 'Ошибка на стороне API. Попробуйте позже',
};

// Превью фото в админке — через API с входом пары
export const contentMediaSrc = (
  weddingId: string,
  id: string,
  variant: 'thumb' | 'display' = 'thumb',
) =>
  `/api/weddings/${encodeURIComponent(weddingId)}/website/media/${encodeURIComponent(id)}/${variant}`;

// Картинки событий из набора дизайна лежат в админке копией: /site-art/<дизайн>/<файл>
export const illustrationSrc = (frontendKey: string, preview: string): string =>
  `/site-art/${encodeURIComponent(frontendKey)}/${preview.split('/').pop() ?? ''}`;

export async function uploadContentMedia(
  weddingId: string,
  file: Blob,
  onProgress: (fraction: number) => void,
  transport: UploadTransport = xhrTransport,
): Promise<GalleryResult<ContentMedia>> {
  try {
    const response = await transport({
      url: `/api/weddings/${encodeURIComponent(weddingId)}/website/media`,
      headers: { 'content-type': file.type || 'application/octet-stream' },
      body: file,
      onProgress,
    });
    if (response.status === 201)
      return { kind: 'ok', data: (await response.json()) as ContentMedia };
    return { kind: classifyGalleryStatus(response.status) };
  } catch {
    return { kind: 'network-error' };
  }
}

// ---------- ошибки черновика по полям ----------

// Ключ ошибки: язык (или «*» для общих полей) и путь поля — «events.<id>.time» или «intro»
export const errorKey = (locale: string | null, path: string): string => `${locale ?? '*'}|${path}`;

export const itemPath = (repeat: RepeatField, itemId: string, field: LeafField): string =>
  `${repeat.key}.${itemId}.${field.key}`;

// Та же проверка, что у API при сохранении (sectionDraftSchema): ошибки раскладываются по полям
export function draftErrors(
  section: SectionSchema,
  draft: SectionDraft,
  locales: readonly string[],
): Record<string, string> {
  const result = sectionDraftSchema(section, locales).safeParse(draft);
  if (result.success) return {};
  const errors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const [area, ...rest] = issue.path.map(String);
    let key: string | null = null;
    if (area === 'content') {
      const [fieldKey, index, leafKey] = rest;
      const repeat = section.fields.find((field) => field.key === fieldKey);
      if (repeat && isRepeat(repeat) && index !== undefined && leafKey !== undefined) {
        const id = itemsOf(draft, repeat)[Number(index)]?.id ?? index;
        key = errorKey(null, `${repeat.key}.${id}.${leafKey}`);
      } else if (fieldKey) key = errorKey(null, fieldKey);
    } else if (area === 'translations') {
      const [locale, ...path] = rest;
      if (locale) key = errorKey(locale, path.join('.'));
    }
    if (key && !errors[key]) errors[key] = issue.message;
  }
  return errors;
}

// На каких языках есть ошибки — чтобы подсказать переключиться
export const errorLocales = (errors: Record<string, string>): string[] =>
  [...new Set(Object.keys(errors).map((key) => key.split('|')[0]!))].filter((lang) => lang !== '*');
