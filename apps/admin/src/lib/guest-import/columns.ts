import {
  IMPORT_CELL_MAX_LENGTH,
  IMPORT_FIELDS,
  normalizeText,
  type ImportField,
  type ImportRow,
} from '@wedding/contracts';
import type { Table } from './read-table';

// Заголовки шаблона и выгрузки: по ним файл узнаётся при загрузке (ADR-02, ADR-04)
export const FIELD_LABELS: Record<ImportField, string> = {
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

export const REQUIRED_FIELDS: readonly ImportField[] = ['firstName'];

// Русские и английские названия колонок; сравниваются без регистра, «ё/е» и знаков препинания.
// «ФИО» одним столбцом сюда не входит: человек сопоставляет его с «Имя» сам (ADR-02).
const SYNONYMS: Record<ImportField, string[]> = {
  household: ['семья', 'название семьи', 'family', 'household', 'family name household'],
  firstName: ['имя', 'first name', 'firstname', 'given name', 'name'],
  lastName: ['фамилия', 'last name', 'lastname', 'surname'],
  isChild: ['ребенок', 'дети', 'child', 'is child', 'kid'],
  plusOne: ['+1', 'плюс один', 'плюс 1', 'plus one', 'plusone', 'plus 1'],
  email: ['email', 'e-mail', 'e mail', 'mail', 'почта', 'электронная почта', 'эл почта'],
  phone: ['телефон', 'тел', 'phone', 'tel', 'mobile', 'мобильный', 'номер телефона'],
  locale: ['язык', 'язык семьи', 'language', 'lang', 'locale'],
  guestNotes: [
    'заметки гостя',
    'заметка гостя',
    'заметки',
    'заметка',
    'примечание',
    'комментарий',
    'notes',
    'note',
    'guest notes',
    'comment',
  ],
  householdNotes: ['заметки семьи', 'заметка семьи', 'family notes', 'household notes'],
};

const normalizeHeader = (text: string) =>
  normalizeText(text)
    .replaceAll(/[()*:.,_/\\-]+/g, ' ')
    .replaceAll(/\s+/g, ' ')
    .trim();

const LOOKUP = new Map<string, ImportField>(
  IMPORT_FIELDS.flatMap((field) =>
    SYNONYMS[field].map((name): [string, ImportField] => [normalizeHeader(name), field]),
  ),
);

// Одно поле — одна колонка (первая подходящая); остальные остаются неопознанными
export type Mapping = (ImportField | null)[];

export function guessMapping(headers: readonly string[]): Mapping {
  const used = new Set<ImportField>();

  return headers.map((header) => {
    const field = LOOKUP.get(normalizeHeader(header));
    if (!field || used.has(field)) return null;
    used.add(field);
    return field;
  });
}

// Какое поле выбрано в нескольких колонках сразу
export function duplicateFields(mapping: Mapping): ImportField[] {
  return IMPORT_FIELDS.filter((field) => mapping.filter((item) => item === field).length > 1);
}

export function missingFields(mapping: Mapping): ImportField[] {
  return REQUIRED_FIELDS.filter((field) => !mapping.includes(field));
}

// Строки файла в строки запроса; полностью пустые строки отбрасываются, номера сохраняются
export function toImportRows(table: Table, mapping: Mapping): ImportRow[] {
  const rows: ImportRow[] = [];

  for (const { row, cells } of table.rows) {
    const item: ImportRow = { row };
    let filled = false;

    mapping.forEach((field, index) => {
      const value = cells[index]?.trim();
      if (!field || !value) return;
      // длиннее предела не отправляем: сервер всё равно скажет «слишком длинное»
      item[field] = value.slice(0, IMPORT_CELL_MAX_LENGTH);
      filled = true;
    });
    if (filled) rows.push(item);
  }

  return rows;
}
