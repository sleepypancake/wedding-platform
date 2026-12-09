// Сборка CSV и XLSX и скачивание файла в браузере (ADR-01, ADR-04). Библиотека XLSX
// подгружается только при сборке XLSX.

export type Cells = string[][];

// Начало ячейки, которое Excel может принять за формулу
const FORMULA_START = /^[=+\-@\t\r\n]/;
// Телефон: плюс в начале, дальше цифры, пробелы, скобки и дефисы. Букв и операторов нет,
// формулой он не станет.
const PHONE = /^\+[\d\s()-]*\d[\d\s()-]*$/;

// Защита от формул в CSV: перед опасной ячейкой ставится апостроф (ADR-04)
export function protectFormula(value: string): string {
  return FORMULA_START.test(value) && !PHONE.test(value) ? `'${value}` : value;
}

const CSV_SEPARATOR = ';';

function csvCell(value: string): string {
  const safe = protectFormula(value);
  return /[;"\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

// UTF-8 с BOM и «;»: русский Excel открывает такой файл без настройки
export function buildCsv(rows: Cells): Blob {
  const text = rows.map((row) => row.map(csvCell).join(CSV_SEPARATOR)).join('\r\n');
  return new Blob(['﻿', text, '\r\n'], { type: 'text/csv;charset=utf-8' });
}

export interface SheetData {
  name: string;
  rows: Cells;
  // ширины колонок в знаках
  widths?: number[];
}

// В названии листа нельзя []:*?/\ и больше 31 знака
const sheetName = (name: string) => name.replaceAll(/[[\]:*?/\\]/g, ' ').slice(0, 31) || 'Лист';

// Все значения — строки: формул в файле не бывает, как бы ни начиналась ячейка (ADR-04)
export async function buildXlsx(sheets: SheetData[]): Promise<Blob> {
  const { default: writeXlsxFile } = await import('write-excel-file/universal-single-thread');

  const file = writeXlsxFile(
    sheets.map(({ name, rows, widths }) => ({
      sheet: sheetName(name),
      data: rows.map((row, index) =>
        row.map((value) => ({
          value,
          type: String,
          // «@»: Excel не пытается превратить телефон в число, а «1-2» в дату
          format: '@',
          ...(index === 0 ? { fontWeight: 'bold' as const } : {}),
        })),
      ),
      ...(widths ? { columns: widths.map((width) => ({ width })) } : {}),
    })),
  );

  return file.toBlob();
}

export type FileFormat = 'xlsx' | 'csv';

// Имя файла из названия свадьбы и даты; всё недопустимое в именах файлов заменяется
export function exportFileName(
  title: string,
  kind: string,
  date: Date,
  format: FileFormat,
): string {
  const clean = title
    // eslint-disable-next-line no-control-regex
    .replaceAll(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, ' ')
    .replaceAll(/\s+/g, ' ')
    // точки в начале дали бы скрытый файл или «..»
    .replace(/^[\s.]+/, '')
    .slice(0, 60)
    .trim();
  const day = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');

  return `${clean || 'Свадьба'} — ${kind} — ${day}.${format}`;
}

export function downloadFile(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
  // скачивание уже началось; ссылку держать дальше незачем
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
