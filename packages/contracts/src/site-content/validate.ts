import { z } from 'zod';
import { textSchema } from '../text.js';
import {
  isLocalized,
  isRepeat,
  type Field,
  type LeafField,
  type RepeatField,
  type SectionSchema,
  type SiteSchema,
} from './fields.js';

// Хранение раздела (ADR-02): части без языка — в WebsiteSection.content, тексты — в
// WebsiteTranslation.content по языкам. Блоки repeat — по устойчивому id:
//   content:      { events: [{ id, time, illustration }] }   ← порядок блоков
//   translations: { ru: { events: { <id>: { title, text } } } }
export type SectionContent = Record<string, unknown>;
export type SectionTexts = Record<string, unknown>;

export interface SectionDraft {
  content: SectionContent;
  translations: Record<string, SectionTexts>;
}

export const URL_MAX_LENGTH = 2000;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const uniqueIds = (ids: readonly string[]) => new Set(ids).size === ids.length;

// ---------- проверка черновика: лимиты и форматы, пустое разрешено ----------

function sharedLeafSchema(field: LeafField): z.ZodType | null {
  switch (field.kind) {
    case 'time':
      return z.union([z.literal(''), z.string().regex(TIME, 'Время в виде ЧЧ:ММ')]);
    case 'url':
      return z.union([
        z.literal(''),
        z
          .url({ protocol: /^https$/, error: 'Ссылка должна начинаться с https://' })
          .max(URL_MAX_LENGTH),
      ]);
    case 'choice':
      return z
        .enum(field.options.map((option) => option.value) as [string, ...string[]])
        .nullable();
    case 'image':
      return z.guid().nullable();
    case 'images':
      return z
        .array(z.guid())
        .max(field.max, `Не больше ${field.max} фото`)
        .refine(uniqueIds, 'Фото повторяется');
    default:
      return null;
  }
}

function textLeafSchema(field: LeafField): z.ZodType | null {
  if (field.kind === 'text') {
    return textSchema
      .max(field.max, `Не длиннее ${field.max} символов`)
      .refine((value) => !/[\r\n]/.test(value), 'Без переносов строки');
  }
  if (field.kind === 'multiline') {
    return textSchema.max(field.max, `Не длиннее ${field.max} символов`);
  }
  return null;
}

function objectOf(
  fields: readonly LeafField[],
  pick: (field: LeafField) => z.ZodType | null,
): Record<string, z.ZodType> {
  const shape: Record<string, z.ZodType> = {};
  for (const field of fields) {
    const schema = pick(field);
    if (schema) shape[field.key] = schema.optional();
  }
  return shape;
}

function repeatItemsSchema(field: RepeatField) {
  return z
    .array(z.strictObject({ id: z.guid(), ...objectOf(field.fields, sharedLeafSchema) }))
    .max(field.max, `Не больше ${field.max}`)
    .refine((items) => uniqueIds(items.map((item) => item.id)), 'Блоки с одинаковым id');
}

// Части раздела без языка
export function sectionContentSchema(section: SectionSchema) {
  const shape: Record<string, z.ZodType> = {};
  for (const field of section.fields) {
    if (isRepeat(field)) shape[field.key] = repeatItemsSchema(field).optional();
    else {
      const schema = sharedLeafSchema(field);
      if (schema) shape[field.key] = schema.optional();
    }
  }
  return z.strictObject(shape);
}

// Тексты раздела на одном языке
export function sectionTextsSchema(section: SectionSchema) {
  const shape: Record<string, z.ZodType> = {};
  for (const field of section.fields) {
    if (isRepeat(field)) {
      shape[field.key] = z
        .record(z.guid(), z.strictObject(objectOf(field.fields, textLeafSchema)))
        .optional();
    } else {
      const schema = textLeafSchema(field);
      if (schema) shape[field.key] = schema.optional();
    }
  }
  return z.strictObject(shape);
}

// Черновик раздела целиком: языки — только языки дизайна, тексты блоков — только у
// существующих блоков (иначе переводы разъедутся с блоками)
export function sectionDraftSchema(section: SectionSchema, locales: readonly string[]) {
  return z
    .object({
      content: sectionContentSchema(section),
      translations: z.partialRecord(
        z.enum(locales as [string, ...string[]]),
        sectionTextsSchema(section),
      ),
    })
    .superRefine((draft, context) => {
      for (const field of section.fields.filter(isRepeat)) {
        const ids = new Set(
          ((draft.content[field.key] as { id: string }[] | undefined) ?? []).map((item) => item.id),
        );
        for (const [locale, texts] of Object.entries(draft.translations)) {
          const byId = (texts?.[field.key] ?? {}) as Record<string, unknown>;
          for (const id of Object.keys(byId)) {
            if (!ids.has(id)) {
              context.addIssue({
                code: 'custom',
                path: ['translations', locale, field.key, id],
                message: 'Перевод блока, которого нет',
              });
            }
          }
        }
      }
    });
}

// ---------- проверка перед публикацией: обязательное на всех языках ----------

export interface PublishIssue {
  section: string;
  sectionLabel: string;
  // номер блока с 1 и его id; нет — поле самого раздела
  item?: number;
  itemId?: string;
  // нет — не хватает блоков (меньше min)
  field?: string;
  fieldLabel: string;
  // нет — поле одинаковое для всех языков
  locale?: string;
}

export const isEmptyValue = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (typeof value === 'string' && value.trim() === '') ||
  (Array.isArray(value) && value.length === 0);

function leafIssues(
  fields: readonly LeafField[],
  shared: Record<string, unknown>,
  textsByLocale: (locale: string) => Record<string, unknown>,
  locales: readonly string[],
  base: Omit<PublishIssue, 'field' | 'fieldLabel' | 'locale'>,
): PublishIssue[] {
  const issues: PublishIssue[] = [];
  for (const field of fields) {
    if (!field.required) continue;
    if (isLocalized(field)) {
      for (const locale of locales) {
        if (isEmptyValue(textsByLocale(locale)[field.key])) {
          issues.push({ ...base, field: field.key, fieldLabel: field.label, locale });
        }
      }
    } else if (isEmptyValue(shared[field.key])) {
      issues.push({ ...base, field: field.key, fieldLabel: field.label });
    }
  }
  return issues;
}

// Что не заполнено для публикации: «раздел · блок · поле · язык» (ADR-03)
export function findPublishIssues(
  schema: SiteSchema,
  sections: Readonly<Record<string, SectionDraft | undefined>>,
  locales: readonly string[],
): PublishIssue[] {
  const issues: PublishIssue[] = [];
  for (const section of schema.sections) {
    const draft = sections[section.key] ?? { content: {}, translations: {} };
    const textsOf = (locale: string) => (draft.translations[locale] ?? {}) as SectionTexts;
    const base = { section: section.key, sectionLabel: section.label };
    const leaves = section.fields.filter((field): field is LeafField => !isRepeat(field));
    issues.push(...leafIssues(leaves, draft.content, textsOf, locales, base));

    for (const field of section.fields.filter(isRepeat)) {
      const items = (draft.content[field.key] ?? []) as ({ id: string } & Record<
        string,
        unknown
      >)[];
      if (items.length < field.min) {
        issues.push({ ...base, fieldLabel: `${field.label}: нужно хотя бы ${field.min}` });
      }
      items.forEach((item, index) => {
        const itemTexts = (locale: string) =>
          ((textsOf(locale)[field.key] as Record<string, Record<string, unknown>> | undefined)?.[
            item.id
          ] ?? {}) as Record<string, unknown>;
        issues.push(
          ...leafIssues(field.fields, item, itemTexts, locales, {
            ...base,
            item: index + 1,
            itemId: item.id,
          }),
        );
      });
    }
  }
  return issues;
}

// ---------- наполнение на одном языке для сайта ----------

function resolveLeaf(
  field: LeafField,
  shared: Record<string, unknown>,
  texts: Record<string, unknown>,
) {
  if (isLocalized(field)) return typeof texts[field.key] === 'string' ? texts[field.key] : '';
  const value = shared[field.key];
  switch (field.kind) {
    case 'choice':
    case 'image':
      return typeof value === 'string' && value !== '' ? value : null;
    case 'images':
      return Array.isArray(value) ? value : [];
    default:
      return typeof value === 'string' ? value : '';
  }
}

function resolveField(field: Field, draft: SectionDraft, locale: string): unknown {
  const texts = (draft.translations[locale] ?? {}) as SectionTexts;
  if (!isRepeat(field)) return resolveLeaf(field, draft.content, texts);
  const items = (draft.content[field.key] ?? []) as ({ id: string } & Record<string, unknown>)[];
  const byId = (texts[field.key] ?? {}) as Record<string, Record<string, unknown>>;
  return items.map((item) => {
    const resolved: Record<string, unknown> = { id: item.id };
    for (const leaf of field.fields)
      resolved[leaf.key] = resolveLeaf(leaf, item, byId[item.id] ?? {});
    return resolved;
  });
}

// Удалённое из схемы поле в старом снимке игнорируется, новое — берётся пустым (ADR-02)
export function resolveContent(
  schema: SiteSchema,
  sections: Readonly<Record<string, SectionDraft | undefined>>,
  locale: string,
): Record<string, Record<string, unknown>> {
  const result: Record<string, Record<string, unknown>> = {};
  for (const section of schema.sections) {
    const draft = sections[section.key] ?? { content: {}, translations: {} };
    const values: Record<string, unknown> = {};
    for (const field of section.fields) values[field.key] = resolveField(field, draft, locale);
    result[section.key] = values;
  }
  return result;
}

// Проверка наполнения, пришедшего на сайт (форма resolveContent)
function resolvedLeafSchema(field: LeafField): z.ZodType {
  switch (field.kind) {
    case 'choice':
      return z
        .enum(field.options.map((option) => option.value) as [string, ...string[]])
        .nullable();
    case 'image':
      return z.guid().nullable();
    case 'images':
      return z.array(z.guid());
    default:
      return z.string();
  }
}

export function resolvedContentSchema(schema: SiteSchema) {
  const sections: Record<string, z.ZodType> = {};
  for (const section of schema.sections) {
    const shape: Record<string, z.ZodType> = {};
    for (const field of section.fields) {
      if (isRepeat(field)) {
        const item: Record<string, z.ZodType> = { id: z.guid() };
        for (const leaf of field.fields) item[leaf.key] = resolvedLeafSchema(leaf);
        shape[field.key] = z.array(z.object(item));
      } else shape[field.key] = resolvedLeafSchema(field);
    }
    sections[section.key] = z.object(shape);
  }
  return z.object(sections);
}

// Все id фото в разделах: для показа на сайте только своих файлов и для уборки (ADR-07)
export function collectMediaIds(
  schema: SiteSchema,
  sections: Readonly<Record<string, { content: SectionContent } | undefined>>,
): Set<string> {
  const ids = new Set<string>();
  const add = (field: LeafField, values: Record<string, unknown>) => {
    const value = values[field.key];
    if (field.kind === 'image' && typeof value === 'string') ids.add(value.toLowerCase());
    if (field.kind === 'images' && Array.isArray(value)) {
      for (const id of value) if (typeof id === 'string') ids.add(id.toLowerCase());
    }
  };
  for (const section of schema.sections) {
    const content = sections[section.key]?.content ?? {};
    for (const field of section.fields) {
      if (!isRepeat(field)) add(field, content);
      else {
        const items = content[field.key];
        if (!Array.isArray(items)) continue;
        for (const item of items as Record<string, unknown>[]) {
          for (const leaf of field.fields) add(leaf, item);
        }
      }
    }
  }
  return ids;
}
