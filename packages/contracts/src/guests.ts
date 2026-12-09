import { z } from 'zod';
import { emailSchema } from './auth.js';
import { localeSchema } from './locale.js';
import { textSchema } from './text.js';

export const HOUSEHOLD_NAME_MAX_LENGTH = 200;
export const GUEST_NAME_MAX_LENGTH = 100;
export const PHONE_MAX_LENGTH = 40;
export const NOTES_MAX_LENGTH = 1000;
// список отдаётся целиком, без страниц (ADR-03 гостей)
export const GUESTS_PER_WEDDING_LIMIT = 1000;
export const HOUSEHOLDS_PER_WEDDING_LIMIT = 1000;
export const GUESTS_PER_REQUEST_LIMIT = 20;

// Необязательный текст: пустая строка и null стирают значение
const optionalText = (max: number) =>
  textSchema
    .max(max)
    .transform((value) => value || null)
    .nullable()
    .optional();

const optionalEmail = z
  .union([z.literal(''), emailSchema])
  .transform((value) => value || null)
  .nullable()
  .optional();

const householdName = textSchema.min(1).max(HOUSEHOLD_NAME_MAX_LENGTH);
const firstName = textSchema.min(1).max(GUEST_NAME_MAX_LENGTH);

const guestFields = {
  firstName,
  lastName: optionalText(GUEST_NAME_MAX_LENGTH),
  isChild: z.boolean().optional(),
  // «может прийти с +1»; действует, только пока гость в семье один
  plusOneAllowed: z.boolean().optional(),
  notes: optionalText(NOTES_MAX_LENGTH),
};

const householdFields = {
  name: householdName,
  contactEmail: optionalEmail,
  contactPhone: optionalText(PHONE_MAX_LENGTH),
  notes: optionalText(NOTES_MAX_LENGTH),
  // язык приглашения семьи; null и пустая строка стирают выбор (ADR-05)
  locale: z
    .union([z.literal(''), localeSchema])
    .transform((value) => value || null)
    .nullable()
    .optional(),
};

export const createGuestRequestSchema = z.object(guestFields);

export const updateGuestRequestSchema = z.object({
  ...guestFields,
  firstName: firstName.optional(),
  // перенос в другую семью той же свадьбы
  householdId: z.guid().optional(),
});

export const createHouseholdRequestSchema = z.object({
  ...householdFields,
  // гости сразу вместе с семьёй: так добавляется одиночный гость
  guests: z.array(createGuestRequestSchema).max(GUESTS_PER_REQUEST_LIMIT).optional(),
});

export const updateHouseholdRequestSchema = z.object({
  ...householdFields,
  name: householdName.optional(),
});

// birthDate не собирается и не отдаётся (ADR-03 гостей)
export const guestSchema = z.object({
  id: z.uuid(),
  householdId: z.uuid(),
  firstName: z.string(),
  lastName: z.string().nullable(),
  isChild: z.boolean(),
  plusOneAllowed: z.boolean(),
  notes: z.string().nullable(),
});

export const householdSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  contactEmail: z.string().nullable(),
  contactPhone: z.string().nullable(),
  notes: z.string().nullable(),
  locale: z.string().nullable(),
  guests: z.array(guestSchema),
});

export type CreateGuestRequest = z.infer<typeof createGuestRequestSchema>;
export type UpdateGuestRequest = z.infer<typeof updateGuestRequestSchema>;
export type CreateHouseholdRequest = z.infer<typeof createHouseholdRequestSchema>;
export type UpdateHouseholdRequest = z.infer<typeof updateHouseholdRequestSchema>;
export type Guest = z.infer<typeof guestSchema>;
export type Household = z.infer<typeof householdSchema>;
