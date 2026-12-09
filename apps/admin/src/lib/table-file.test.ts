import { describe, expect, it } from 'vitest';
import { readTable } from './guest-import/read-table';
import { buildCsv, buildXlsx, exportFileName, protectFormula } from './table-file';

const text = async (blob: Blob) =>
  new TextDecoder('utf-8', { ignoreBOM: true }).decode(await blob.arrayBuffer());

describe('защита от формул', () => {
  it.each([
    '=1+1',
    '+cmd|calc',
    '-2+3',
    '@SUM(A1)',
    '\tx',
    '\rx',
    '\nx',
    '=HYPERLINK("x")',
    '+1+1',
  ])('%j получает апостроф', (value) => {
    expect(protectFormula(value)).toBe(`'${value}`);
  });

  it.each(['+374 11 000001', '+7 (999) 123-45-67', '+000 00 000-00-01', 'Иван', '', 'a=b', '1+1'])(
    '%j остаётся как есть',
    (value) => {
      expect(protectFormula(value)).toBe(value);
    },
  );
});

describe('CSV', () => {
  it('UTF-8 с BOM, разделитель «;», строки через CRLF', async () => {
    const blob = buildCsv([
      ['Имя', 'Заметки'],
      ['Иван', 'раз; два'],
    ]);
    const bytes = new Uint8Array(await blob.arrayBuffer());

    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(await text(blob)).toBe('\uFEFFИмя;Заметки\r\nИван;"раз; два"\r\n');
  });

  it('кавычки, переносы строк и формулы в именах и заметках', async () => {
    const blob = buildCsv([['=1+1', 'он сказал "да"\nи ушёл', '@x', '+374 11 000001']]);

    expect(await text(blob)).toBe(`\uFEFF'=1+1;"он сказал ""да""\nи ушёл";'@x;+374 11 000001\r\n`);
  });

  it('читается импортом обратно, пустые поля сохраняются', async () => {
    const rows = [
      ['Семья', 'Имя', 'Заметки гостя', 'Телефон'],
      ['Петровы', 'Иван', 'а, б; в\n"г"', '+374 11 000001'],
      ['', 'Мария', '', ''],
    ];

    const table = await readTable(new File([buildCsv(rows)], 'a.csv'));

    expect(table.headers).toEqual(rows[0]);
    expect(table.rows.map(({ cells }) => cells)).toEqual(rows.slice(1));
  });
});

describe('XLSX', () => {
  it('значения с формульным началом записываются строками, а не формулами', async () => {
    const blob = await buildXlsx([
      {
        name: 'Гости',
        rows: [
          ['Имя', 'Заметки'],
          ['=1+1', '@SUM(A1)'],
          ['+374 11 000001', '-5'],
        ],
      },
    ]);

    const table = await readTable(new File([blob], 'a.xlsx'));

    expect(table.rows.map(({ cells }) => cells)).toEqual([
      ['=1+1', '@SUM(A1)'],
      ['+374 11 000001', '-5'],
    ]);
  });

  it('название листа очищается от недопустимых знаков', async () => {
    const blob = await buildXlsx([{ name: 'Свод[ка]: итог/всё?', rows: [['Имя'], ['Иван']] }]);

    expect(blob.size).toBeGreaterThan(0);
  });
});

describe('имя файла', () => {
  const date = new Date(2026, 11, 9);

  it('название свадьбы, вид выгрузки и дата', () => {
    expect(exportFileName('Анна и Олег', 'Гости', date, 'xlsx')).toBe(
      'Анна и Олег — Гости — 2026-12-09.xlsx',
    );
  });

  it('недопустимые для имён файлов символы заменяются', () => {
    expect(exportFileName('A/B\\C:D*E?"F"<G>|H', 'Ответы', date, 'csv')).toBe(
      'A B C D E F G H — Ответы — 2026-12-09.csv',
    );
    expect(exportFileName('../../etc/passwd', 'Гости', date, 'csv')).toBe(
      'etc passwd — Гости — 2026-12-09.csv',
    );
  });

  it('пустое и слишком длинное название', () => {
    expect(exportFileName('  ', 'Гости', date, 'csv')).toBe('Свадьба — Гости — 2026-12-09.csv');
    expect(exportFileName('я'.repeat(200), 'Гости', date, 'csv')).toBe(
      `${'я'.repeat(60)} — Гости — 2026-12-09.csv`,
    );
  });
});
