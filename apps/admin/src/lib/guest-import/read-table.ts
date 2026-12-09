import { IMPORT_COLUMNS_LIMIT, IMPORT_FILE_MAX_BYTES, IMPORT_ROWS_LIMIT } from '@wedding/contracts';

// Чтение CSV и XLSX в браузере (ADR-01). Библиотеки подгружаются только здесь, при выборе файла.

export interface Table {
  headers: string[];
  // номер строки — как в файле, с учётом заголовка
  rows: { row: number; cells: string[] }[];
}

// Ошибка, текст которой можно показать человеку
export class TableReadError extends Error {}

const MIB = 1024 * 1024;
// Развёрнутый размер XLSX: настоящая таблица на 1000 строк далеко не так велика
const UNPACKED_LIMIT = 64 * MIB;

const startsWith = (bytes: Uint8Array, ...head: number[]) =>
  head.every((byte, index) => bytes[index] === byte);

export async function readTable(file: File): Promise<Table> {
  if (file.size > IMPORT_FILE_MAX_BYTES) {
    throw new TableReadError(`Файл больше ${IMPORT_FILE_MAX_BYTES / MIB} МиБ`);
  }
  if (file.size === 0) throw new TableReadError('Файл пустой');

  const bytes = new Uint8Array(await readBytes(file));
  const name = file.name.toLowerCase();

  // «PK» — архив, из которого состоит XLSX; D0 CF 11 E0 — старый формат .xls
  if (startsWith(bytes, 0x50, 0x4b)) return limit(await readXlsx(bytes));
  if (startsWith(bytes, 0xd0, 0xcf, 0x11, 0xe0)) {
    throw new TableReadError(
      'Старый формат .xls не читается. Сохраните таблицу как .xlsx или .csv',
    );
  }
  if (name.endsWith('.xlsx')) {
    throw new TableReadError('Файл не похож на XLSX: он повреждён или это другой формат');
  }
  if (/\.(csv|txt|tsv)$/.test(name)) return limit(await readCsv(bytes));

  throw new TableReadError('Нужен файл .xlsx или .csv');
}

function readBytes(file: Blob): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') return file.arrayBuffer();

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(new TableReadError('Не получилось прочитать файл'));
    reader.readAsArrayBuffer(file);
  });
}

export function decodeCsv(bytes: Uint8Array): string {
  if (startsWith(bytes, 0xff, 0xfe) || startsWith(bytes, 0xfe, 0xff)) {
    throw new TableReadError('Файл в кодировке UTF-16. Сохраните его как CSV в UTF-8');
  }
  try {
    // BOM в начале UTF-8 отбрасывается
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // CSV из русского Excel на Windows бывает в windows-1251
    return new TextDecoder('windows-1251').decode(bytes);
  }
}

// Разделитель — тот знак из «;», «,» и табуляции, которого больше в строке заголовков
// (вне кавычек). Без разделителя файл из одной колонки.
export function detectDelimiter(text: string): string {
  const head = text.split(/\r?\n/).find((line) => line.trim() !== '') ?? '';
  const counts = new Map<string, number>([
    [';', 0],
    [',', 0],
    ['\t', 0],
  ]);
  let quoted = false;
  for (const char of head) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && counts.has(char)) counts.set(char, (counts.get(char) ?? 0) + 1);
  }

  let best = ';';
  for (const [char, count] of counts) if (count > (counts.get(best) ?? 0)) best = char;
  return best;
}

async function readCsv(bytes: Uint8Array): Promise<Table> {
  const { default: Papa } = await import('papaparse');
  const text = decodeCsv(bytes);
  const { data } = Papa.parse<string[]>(text, {
    delimiter: detectDelimiter(text),
    skipEmptyLines: false,
  });

  return toTable(data.map((cells) => cells.map((cell) => String(cell ?? ''))));
}

async function readXlsx(bytes: Uint8Array): Promise<Table> {
  if (unpackedSize(bytes) > UNPACKED_LIMIT) {
    throw new TableReadError('Файл слишком большой после распаковки. Это не обычная таблица');
  }

  const { readSheet } = await import('read-excel-file/universal-single-thread');
  try {
    // первый лист; числа читаются как текст, чтобы телефон не превращался в 3,7E+11
    const sheet = await readSheet(bytes, 1, { parseNumber: (text: string) => text });
    return toTable(sheet.map((row) => row.map(cellText)));
  } catch (error) {
    if (error instanceof TableReadError) throw error;
    throw new TableReadError('Не получилось прочитать XLSX: файл повреждён или защищён паролем');
  }
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) {
    const iso = value.toISOString();
    return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : iso;
  }
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';

  return String(value);
}

// Первая непустая строка — заголовки; пустые строки не попадают в таблицу, но номера остаются
function toTable(grid: string[][]): Table {
  const isBlank = (cells: string[]) => cells.every((cell) => cell.trim() === '');
  const first = grid.findIndex((cells) => !isBlank(cells));
  if (first === -1) throw new TableReadError('В файле нет данных');

  const headers = (grid[first] ?? []).map((cell) => cell.trim());
  const rows = grid
    .map((cells, index) => ({ row: index + 1, cells }))
    .filter(({ row, cells }) => row > first + 1 && !isBlank(cells));

  return { headers, rows };
}

function limit(table: Table): Table {
  // reduce, а не Math.max(...rows): на сотнях тысяч строк spread падает с RangeError
  const width = table.rows.reduce(
    (widest, { cells }) => Math.max(widest, lastFilled(cells)),
    lastFilled(table.headers),
  );
  if (width > IMPORT_COLUMNS_LIMIT) {
    throw new TableReadError(`В файле больше ${IMPORT_COLUMNS_LIMIT} колонок`);
  }
  if (table.rows.length === 0)
    throw new TableReadError('В файле только заголовки, строк с гостями нет');
  if (table.rows.length > IMPORT_ROWS_LIMIT) {
    throw new TableReadError(
      `В файле ${table.rows.length} строк, а за раз можно не больше ${IMPORT_ROWS_LIMIT}. Разделите файл на части`,
    );
  }

  return {
    headers: table.headers.slice(0, width),
    rows: table.rows.map(({ row, cells }) => ({ row, cells: cells.slice(0, width) })),
  };
}

const lastFilled = (cells: string[]) =>
  cells.reduce((last, cell, index) => (cell.trim() === '' ? last : index + 1), 0);

// Сумма развёрнутых размеров файлов архива по его оглавлению, ничего не распаковывая:
// так «архив-бомба» отсекается до чтения
export function unpackedSize(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const broken = () =>
    new TableReadError('Файл не похож на XLSX: он повреждён или это другой формат');

  let end = -1;
  for (let at = bytes.length - 22; at >= Math.max(0, bytes.length - 22 - 0xffff); at -= 1) {
    if (view.getUint32(at, true) === 0x06054b50) {
      end = at;
      break;
    }
  }
  if (end === -1) throw broken();

  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  let total = 0;
  for (let index = 0; index < count; index += 1) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) throw broken();
    const size = view.getUint32(at + 24, true);
    // 0xFFFFFFFF — размер записан в расширении ZIP64: такие файлы здесь не бывают
    if (size === 0xffffffff) return Number.POSITIVE_INFINITY;
    total += size;
    at +=
      46 +
      view.getUint16(at + 28, true) +
      view.getUint16(at + 30, true) +
      view.getUint16(at + 32, true);
  }

  return total;
}
