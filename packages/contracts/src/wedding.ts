import { z } from 'zod';
import { textSchema } from './text.js';

export const WEDDING_NAME_MAX_LENGTH = 200;
export const WEDDING_SLUG_MAX_LENGTH = 63;
// совпадает со значением по умолчанию в WeddingSettings
export const DEFAULT_TIMEZONE = 'Asia/Yerevan';

export const weddingNameSchema = textSchema.min(1).max(WEDDING_NAME_MAX_LENGTH);

// Годится для адреса: латиница в нижнем регистре, цифры и одиночные дефисы
export const weddingSlugSchema = z
  .string()
  .max(WEDDING_SLUG_MAX_LENGTH)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

export const weddingStatusSchema = z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']);

// Имя из базы IANA: «Регион/Город» или UTC. Смещения вроде +03:00 не принимаются.
const TIMEZONE_SHAPE = /^(UTC|[A-Z][A-Za-z_]+(\/[A-Za-z0-9_+-]+)+)$/;

function isKnownTimezone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export const timezoneSchema = z
  .string()
  .max(64)
  .regex(TIMEZONE_SHAPE)
  .refine(isKnownTimezone, 'Неизвестный часовой пояс');

// Момент времени в ISO 8601; границы отсекают опечатки в годе
export const eventDateSchema = z.iso.datetime({ offset: true }).refine((value) => {
  const year = new Date(value).getUTCFullYear();
  return year >= 1900 && year <= 2200;
}, 'Год вне допустимых границ');

export const createWeddingRequestSchema = z.object({
  name: weddingNameSchema,
  slug: weddingSlugSchema,
  eventDate: eventDateSchema.nullable().optional(),
  timezone: timezoneSchema.optional(),
});

export const updateWeddingRequestSchema = z.object({
  name: weddingNameSchema.optional(),
  eventDate: eventDateSchema.nullable().optional(),
  timezone: timezoneSchema.optional(),
});

// slug и статус меняет только администратор платформы (ADR-02 свадеб)
export const updateWeddingManagementRequestSchema = z.object({
  slug: weddingSlugSchema.optional(),
  status: weddingStatusSchema.optional(),
});

export const weddingSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  status: weddingStatusSchema,
  eventDate: z.string().nullable(),
  timezone: z.string(),
});

export type WeddingStatus = z.infer<typeof weddingStatusSchema>;
export type CreateWeddingRequest = z.infer<typeof createWeddingRequestSchema>;
export type UpdateWeddingRequest = z.infer<typeof updateWeddingRequestSchema>;
export type UpdateWeddingManagementRequest = z.infer<typeof updateWeddingManagementRequestSchema>;
export type Wedding = z.infer<typeof weddingSchema>;
