import { z } from 'zod';
import { emailSchema } from './auth.js';
import {
  GUEST_NAME_MAX_LENGTH,
  GUESTS_PER_WEDDING_LIMIT,
  HOUSEHOLDS_PER_WEDDING_LIMIT,
  HOUSEHOLD_NAME_MAX_LENGTH,
  NOTES_MAX_LENGTH,
  PHONE_MAX_LENGTH,
} from './guests.js';
import { localeSchema } from './locale.js';
import { parseYesNo } from './yes-no.js';

// Пределы чтения файла (ADR-01). Файл читает браузер, API получает только строки.
export const IMPORT_FILE_MAX_BYTES = 5 * 1024 * 1024;
export const IMPORT_ROWS_LIMIT = 1000;
export const IMPORT_COLUMNS_LIMIT = 30;
// Ячейка длиннее любого поля на единицу: «слишком длинное» видно, а запрос не отклоняется целиком
export const IMPORT_CELL_MAX_LENGTH = NOTES_MAX_LENGTH + 1;

// Поля строки импорта (ADR-02); порядок — порядок колонок в шаблоне и выгрузке
export const IMPORT_FIELDS = [
  'household',
  'firstName',
  'lastName',
  'isChild',
  'plusOne',
  'email',
  'phone',
  'locale',
  'guestNotes',
  'householdNotes',
] as const;

export type ImportField = (typeof IMPORT_FIELDS)[number];

const cell = z.string().max(IMPORT_CELL_MAX_LENGTH).optional();

// Ячейки как в файле: что в них можно, а что нет, решает проверка строки (parseImportRow),
// чтобы одна плохая ячейка не отклоняла весь файл
export const importRowSchema = z.strictObject({
  // номер строки в файле (с заголовком), для сообщений об ошибках
  row: z.int().min(1).max(1_000_000),
  household: cell,
  firstName: cell,
  lastName: cell,
  isChild: cell,
  plusOne: cell,
  email: cell,
  phone: cell,
  locale: cell,
  guestNotes: cell,
  householdNotes: cell,
});

const importRowsSchema = z.array(importRowSchema).min(1).max(IMPORT_ROWS_LIMIT);

export const guestImportPreviewRequestSchema = z.strictObject({ rows: importRowsSchema });

// expected — числа, которые человек видел в предпросмотре (ADR-03)
export const guestImportApplyRequestSchema = z.strictObject({
  rows: importRowsSchema,
  expected: z.strictObject({
    households: z.int().min(0).max(HOUSEHOLDS_PER_WEDDING_LIMIT),
    guests: z.int().min(0).max(GUESTS_PER_WEDDING_LIMIT),
  }),
});

export const importIssueSchema = z.object({ row: z.int(), message: z.string() });

// Один отчёт для предпросмотра и применения (ADR-03)
export const guestImportReportSchema = z.object({
  // строки с данными; пустые строки не считаются
  rows: z.int(),
  newHouseholds: z.int(),
  // всего новых гостей: и в новых семьях, и в уже внесённых
  newGuests: z.int(),
  guestsInExistingHouseholds: z.int(),
  duplicates: z.array(importIssueSchema),
  errors: z.array(importIssueSchema),
  warnings: z.array(importIssueSchema),
  // не null, если добавление вышло бы за предел свадьбы: тогда добавить ничего нельзя
  limitMessage: z.string().nullable(),
});

export const guestImportResultSchema = z.object({
  // false: ничего не записано, отчёт показывает, что добавилось бы сейчас
  applied: z.boolean(),
  report: guestImportReportSchema,
});

export type ImportRow = z.infer<typeof importRowSchema>;
export type GuestImportPreviewRequest = z.infer<typeof guestImportPreviewRequestSchema>;
export type GuestImportApplyRequest = z.infer<typeof guestImportApplyRequestSchema>;
export type ImportIssue = z.infer<typeof importIssueSchema>;
export type GuestImportReport = z.infer<typeof guestImportReportSchema>;
export type GuestImportResult = z.infer<typeof guestImportResultSchema>;

// Строка после проверки: всё очищено и приведено к типам
export interface ParsedImportRow {
  row: number;
  household: string | null;
  firstName: string;
  lastName: string | null;
  isChild: boolean;
  plusOne: boolean;
  email: string | null;
  phone: string | null;
  locale: string | null;
  guestNotes: string | null;
  householdNotes: string | null;
}

export type ImportRowCheck =
  | { kind: 'empty' }
  | { kind: 'invalid'; errors: string[] }
  | { kind: 'ok'; value: ParsedImportRow; warnings: string[] };

const NAMES: Record<ImportField, string> = {
  household: 'Семья',
  firstName: 'Имя',
  lastName: 'Фамилия',
  isChild: 'Ребёнок',
  plusOne: '+1',
  email: 'Email',
  phone: 'Телефон',
  locale: 'Язык',
  guestNotes: 'Заметки гостя',
  householdNotes: 'Заметки семьи',
};

// Значение ячейки в тексте ошибки: коротко и без управляющих символов
const quote = (value: string) =>
  // eslint-disable-next-line no-control-regex
  `«${value.replaceAll(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 30)}»`;

// Проверка одной строки; languages — языки свадьбы. Сервер проверяет заново всё, что пришло.
export function parseImportRow(input: ImportRow, languages: readonly string[]): ImportRowCheck {
  const errors: string[] = [];
  const warnings: string[] = [];

  const text = (field: ImportField, max: number): string | null => {
    const value = (input[field] ?? '').trim();
    if (value.includes('\u0000')) {
      errors.push(`«${NAMES[field]}»: недопустимый символ`);
      return null;
    }
    if (value.length > max) {
      errors.push(`«${NAMES[field]}»: не длиннее ${max} символов`);
      return null;
    }
    return value || null;
  };
  const flag = (field: 'isChild' | 'plusOne'): boolean => {
    const value = input[field] ?? '';
    const parsed = parseYesNo(value);
    if (parsed === null) {
      errors.push(
        `«${NAMES[field]}»: не понятно значение ${quote(value.trim())}, нужно да или нет`,
      );
      return false;
    }
    return parsed;
  };

  const cells = IMPORT_FIELDS.map((field) => (input[field] ?? '').trim());
  if (cells.every((value) => value === '')) return { kind: 'empty' };

  const household = text('household', HOUSEHOLD_NAME_MAX_LENGTH);
  const firstName = text('firstName', GUEST_NAME_MAX_LENGTH);
  if (!firstName && !errors.some((message) => message.startsWith('«Имя»'))) {
    errors.push('Не указано имя');
  }
  const lastName = text('lastName', GUEST_NAME_MAX_LENGTH);
  const isChild = flag('isChild');
  const plusOne = flag('plusOne');

  let email = text('email', 254);
  if (email) {
    const parsed = emailSchema.safeParse(email);
    if (parsed.success) email = parsed.data;
    else {
      errors.push('«Email»: некорректный адрес');
      email = null;
    }
  }
  const phone = text('phone', PHONE_MAX_LENGTH);
  const guestNotes = text('guestNotes', NOTES_MAX_LENGTH);
  const householdNotes = text('householdNotes', NOTES_MAX_LENGTH);

  // Язык принимается, если он есть у свадьбы; написание берётся из списка языков свадьбы
  let locale: string | null = null;
  const requested = text('locale', 20);
  if (requested) {
    const known = languages.find((code) => code.toLowerCase() === requested.toLowerCase());
    if (known && localeSchema.safeParse(known).success) locale = known;
    else
      warnings.push(`Язык ${quote(requested)} не подключён к свадьбе, язык семьи оставлен пустым`);
  }

  if (errors.length > 0 || !firstName) return { kind: 'invalid', errors };

  return {
    kind: 'ok',
    value: {
      row: input.row,
      household,
      firstName,
      lastName,
      isChild,
      plusOne,
      email,
      phone,
      locale,
      guestNotes,
      householdNotes,
    },
    warnings,
  };
}
