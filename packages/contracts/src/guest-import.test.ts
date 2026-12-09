import { describe, expect, it } from 'vitest';
import {
  IMPORT_CELL_MAX_LENGTH,
  IMPORT_ROWS_LIMIT,
  guestImportApplyRequestSchema,
  guestImportPreviewRequestSchema,
  parseImportRow,
  type ImportRow,
} from './guest-import.js';

const NUL = String.fromCharCode(0);
const languages = ['ru', 'pt-BR'];
const row = (data: Partial<ImportRow> = {}): ImportRow => ({ row: 2, firstName: 'Иван', ...data });

describe('запрос импорта', () => {
  it('принимает строки и отклоняет пустой список и лишние строки', () => {
    expect(guestImportPreviewRequestSchema.safeParse({ rows: [row()] }).success).toBe(true);
    expect(guestImportPreviewRequestSchema.safeParse({ rows: [] }).success).toBe(false);

    const many = Array.from({ length: IMPORT_ROWS_LIMIT + 1 }, (_, index) =>
      row({ row: index + 2 }),
    );
    expect(guestImportPreviewRequestSchema.safeParse({ rows: many }).success).toBe(false);
    expect(
      guestImportPreviewRequestSchema.safeParse({ rows: many.slice(0, IMPORT_ROWS_LIMIT) }).success,
    ).toBe(true);
  });

  it('отклоняет лишние поля, слишком длинную ячейку и плохой номер строки', () => {
    const parse = (value: unknown) => guestImportPreviewRequestSchema.safeParse({ rows: [value] });

    expect(parse({ ...row(), extra: 'x' }).success).toBe(false);
    expect(parse(row({ guestNotes: 'я'.repeat(IMPORT_CELL_MAX_LENGTH + 1) })).success).toBe(false);
    expect(parse(row({ guestNotes: 'я'.repeat(IMPORT_CELL_MAX_LENGTH) })).success).toBe(true);
    expect(parse(row({ row: 0 })).success).toBe(false);
    expect(parse(row({ row: 1.5 })).success).toBe(false);
    expect(parse({ row: 2, firstName: 5 }).success).toBe(false);
  });

  it('нулевой символ в ячейке не отклоняет запрос: он будет ошибкой строки', () => {
    expect(
      guestImportPreviewRequestSchema.safeParse({ rows: [row({ firstName: `a${NUL}` })] }).success,
    ).toBe(true);
  });

  it('применение требует числа, которые видел человек', () => {
    const apply = (expected: unknown) =>
      guestImportApplyRequestSchema.safeParse({ rows: [row()], expected });

    expect(apply({ households: 1, guests: 2 }).success).toBe(true);
    expect(apply({ households: -1, guests: 2 }).success).toBe(false);
    expect(apply({ households: 1 }).success).toBe(false);
    expect(guestImportApplyRequestSchema.safeParse({ rows: [row()] }).success).toBe(false);
  });
});

describe('проверка строки', () => {
  it('пустая строка пропускается', () => {
    expect(parseImportRow({ row: 5 }, languages)).toEqual({ kind: 'empty' });
    expect(parseImportRow({ row: 5, firstName: '  ', phone: '' }, languages)).toEqual({
      kind: 'empty',
    });
  });

  it('разбирает все поля и очищает пробелы', () => {
    const check = parseImportRow(
      {
        row: 3,
        household: ' Петровы ',
        firstName: ' Иван ',
        lastName: 'Петров',
        isChild: 'нет',
        plusOne: 'да',
        email: ' Test-User@Example.test ',
        phone: '+374 11 000000',
        locale: 'PT-br',
        guestNotes: 'без глютена',
        householdNotes: 'стол у окна',
      },
      languages,
    );

    expect(check).toEqual({
      kind: 'ok',
      warnings: [],
      value: {
        row: 3,
        household: 'Петровы',
        firstName: 'Иван',
        lastName: 'Петров',
        isChild: false,
        plusOne: true,
        email: 'test-user@example.test',
        phone: '+374 11 000000',
        locale: 'pt-BR',
        guestNotes: 'без глютена',
        householdNotes: 'стол у окна',
      },
    });
  });

  it('пустые необязательные поля становятся null, отметки — «нет»', () => {
    const check = parseImportRow(row(), languages);

    expect(check).toMatchObject({
      kind: 'ok',
      value: {
        household: null,
        lastName: null,
        isChild: false,
        plusOne: false,
        email: null,
        phone: null,
        locale: null,
        guestNotes: null,
        householdNotes: null,
      },
    });
  });

  it('без имени строка с ошибкой', () => {
    expect(parseImportRow({ row: 2, lastName: 'Петров' }, languages)).toEqual({
      kind: 'invalid',
      errors: ['Не указано имя'],
    });
  });

  it('слишком длинные поля — ошибка с названием поля и пределом', () => {
    const check = parseImportRow(
      row({ firstName: 'и'.repeat(101), household: 'с'.repeat(201), phone: '1'.repeat(41) }),
      languages,
    );

    expect(check).toMatchObject({ kind: 'invalid' });
    const errors = check.kind === 'invalid' ? check.errors : [];
    expect(errors).toContain('«Имя»: не длиннее 100 символов');
    expect(errors).toContain('«Семья»: не длиннее 200 символов');
    expect(errors).toContain('«Телефон»: не длиннее 40 символов');
    expect(errors).toHaveLength(3);
  });

  it('нулевой символ — ошибка строки, значение в сообщение не попадает', () => {
    const check = parseImportRow(row({ guestNotes: `секрет${NUL}` }), languages);

    expect(check).toEqual({ kind: 'invalid', errors: ['«Заметки гостя»: недопустимый символ'] });
  });

  it('опечатка в отметке — ошибка, а не угадывание', () => {
    const check = parseImportRow(row({ isChild: 'дп', plusOne: 'может быть' }), languages);

    expect(check).toEqual({
      kind: 'invalid',
      errors: [
        '«Ребёнок»: не понятно значение «дп», нужно да или нет',
        '«+1»: не понятно значение «может быть», нужно да или нет',
      ],
    });
  });

  it('некорректный email — ошибка', () => {
    expect(parseImportRow(row({ email: 'не-адрес' }), languages)).toEqual({
      kind: 'invalid',
      errors: ['«Email»: некорректный адрес'],
    });
  });

  it('язык не из списка свадьбы — предупреждение, язык пустой', () => {
    const check = parseImportRow(row({ locale: 'de' }), languages);

    expect(check).toMatchObject({
      kind: 'ok',
      value: { locale: null },
      warnings: ['Язык «de» не подключён к свадьбе, язык семьи оставлен пустым'],
    });
  });

  it('формула в ячейке остаётся обычным текстом', () => {
    const check = parseImportRow(row({ firstName: '=1+1' }), languages);

    expect(check).toMatchObject({ kind: 'ok', value: { firstName: '=1+1' } });
  });
});
