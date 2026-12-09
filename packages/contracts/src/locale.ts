import { z } from 'zod';
import { textSchema } from './text.js';

export const LOCALE_MAX_LENGTH = 20;
export const WEDDING_LANGUAGES_LIMIT = 10;

// Код языка вида «ru», «en», «pt-BR»: сверка со списком языков свадьбы — дело API и сайта
export const localeSchema = z
  .string()
  .max(LOCALE_MAX_LENGTH)
  .regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/);

// Языки сайта свадьбы: первый — основной (ADR-05)
export const weddingLanguagesSchema = z
  .array(localeSchema)
  .min(1)
  .max(WEDDING_LANGUAGES_LIMIT)
  .refine(
    (languages) => new Set(languages).size === languages.length,
    'Языки не должны повторяться',
  );

// Текст по языкам: { "ru": "…", "en": "…" }. Есть ли основной язык, проверяет API.
export const localizedTextSchema = (maxLength: number) =>
  z.record(localeSchema, textSchema.min(1).max(maxLength)).refine((text) => {
    const count = Object.keys(text).length;
    return count >= 1 && count <= WEDDING_LANGUAGES_LIMIT;
  }, 'Нужен текст хотя бы на одном языке');

export type LocalizedText = Record<string, string>;
