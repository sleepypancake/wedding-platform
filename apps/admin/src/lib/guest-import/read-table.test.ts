import { describe, expect, it } from 'vitest';
import { guessMapping, toImportRows, duplicateFields, missingFields } from './columns';
import { decodeCsv, readTable, TableReadError, unpackedSize } from './read-table';
import { buildCsv, buildXlsx } from '@/lib/table-file';
import { TEMPLATE_ROWS } from './template';

const NUL = String.fromCharCode(0);

const file = (parts: BlobPart[], name: string) => new File(parts, name);
const csv = (text: string, name = 'guests.csv') => file([text], name);
const bytes = (...values: number[]) => new Uint8Array(values);

async function xlsx(rows: string[][]) {
  return file([await buildXlsx([{ name: 'Гости', rows }])], 'guests.xlsx');
}

describe('чтение CSV', () => {
  it('разделитель «;» и «,», номера строк считаются с заголовком', async () => {
    for (const separator of [';', ',']) {
      const table = await readTable(
        csv(
          ['Имя', 'Фамилия'].join(separator) +
            `\nИван${separator}Петров\nМария${separator}Петрова\n`,
        ),
      );

      expect(table.headers).toEqual(['Имя', 'Фамилия']);
      expect(table.rows).toEqual([
        { row: 2, cells: ['Иван', 'Петров'] },
        { row: 3, cells: ['Мария', 'Петрова'] },
      ]);
    }
  });

  it('UTF-8 с BOM и без него, кириллица читается', async () => {
    const withBom = await readTable(
      file([bytes(0xef, 0xbb, 0xbf), 'Имя;Фамилия\nЁжик;Щукин'], 'a.csv'),
    );
    const without = await readTable(csv('Имя;Фамилия\nЁжик;Щукин'));

    expect(withBom.headers[0]).toBe('Имя');
    expect(withBom.rows[0]!.cells).toEqual(['Ёжик', 'Щукин']);
    expect(without).toEqual(withBom);
  });

  it('windows-1251, если файл не UTF-8', async () => {
    // «Имя;Фамилия\nИван;Петров» в windows-1251
    const cp1251 = bytes(
      0xc8,
      0xec,
      0xff,
      0x3b,
      0xd4,
      0xe0,
      0xec,
      0xe8,
      0xeb,
      0xe8,
      0xff,
      0x0a,
      0xc8,
      0xe2,
      0xe0,
      0xed,
      0x3b,
      0xcf,
      0xe5,
      0xf2,
      0xf0,
      0xee,
      0xe2,
    );

    const table = await readTable(file([cp1251], 'a.csv'));

    expect(table.headers).toEqual(['Имя', 'Фамилия']);
    expect(table.rows[0]!.cells).toEqual(['Иван', 'Петров']);
  });

  it('UTF-16 — понятная ошибка', async () => {
    await expect(readTable(file([bytes(0xff, 0xfe, 0x41, 0x00)], 'a.csv'))).rejects.toThrow(
      /UTF-16/,
    );
  });

  it('кавычки, запятые, переносы строк и «;» внутри ячейки', async () => {
    const table = await readTable(
      csv('Имя;Заметки гостя\r\nИван;"Без ""орехов"", не;острое\nвторая строка"\r\nМария;ok\r\n'),
    );

    expect(table.rows).toEqual([
      { row: 2, cells: ['Иван', 'Без "орехов", не;острое\nвторая строка'] },
      { row: 3, cells: ['Мария', 'ok'] },
    ]);
  });

  it('пустые строки пропускаются, номера строк сохраняются', async () => {
    const table = await readTable(csv('\nИмя;Фамилия\nИван;Петров\n\n;\nМария;\n'));

    expect(table.headers).toEqual(['Имя', 'Фамилия']);
    expect(table.rows.map(({ row }) => row)).toEqual([3, 6]);
  });

  it('нулевой символ читается как есть: ошибкой строки его сделает проверка', async () => {
    const table = await readTable(csv(`Имя\nИв${NUL}ан\n`));

    expect(table.rows[0]!.cells[0]).toBe(`Ив${NUL}ан`);
  });

  it('формула в ячейке остаётся текстом', async () => {
    const table = await readTable(csv('Имя\n=1+1\n'));

    expect(table.rows[0]!.cells[0]).toBe('=1+1');
  });

  it('decodeCsv отличает UTF-8 от windows-1251', () => {
    expect(decodeCsv(new TextEncoder().encode('Привет'))).toBe('Привет');
    expect(decodeCsv(bytes(0xcf, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2))).toBe('Привет');
  });
});

describe('чтение XLSX', () => {
  it('читает первый лист, всё как текст', async () => {
    const table = await readTable(
      await xlsx([
        ['Имя', 'Телефон'],
        ['Иван', '+374 11 000001'],
        ['=1+1', '0123456'],
      ]),
    );

    expect(table.headers).toEqual(['Имя', 'Телефон']);
    expect(table.rows).toEqual([
      { row: 2, cells: ['Иван', '+374 11 000001'] },
      { row: 3, cells: ['=1+1', '0123456'] },
    ]);
  });

  it('файл, собранный шаблоном, читается и сопоставляется целиком', async () => {
    const table = await readTable(await xlsx(TEMPLATE_ROWS));
    const mapping = guessMapping(table.headers);

    expect(mapping).toEqual([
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
    ]);
    expect(toImportRows(table, mapping)).toHaveLength(5);
  });

  it('битый файл с заголовком архива — понятная ошибка', async () => {
    const broken = file([bytes(0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5, 6)], 'a.xlsx');

    await expect(readTable(broken)).rejects.toBeInstanceOf(TableReadError);
  });

  it('не XLSX под именем .xlsx — ошибка', async () => {
    await expect(readTable(file(['просто текст'], 'a.xlsx'))).rejects.toThrow(/не похож на XLSX/);
  });

  it('старый .xls — подсказка сохранить иначе', async () => {
    const old = file([bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1)], 'a.xls');

    await expect(readTable(old)).rejects.toThrow(/\.xlsx или \.csv/);
  });

  it('архив-бомба отсекается по оглавлению, не распаковываясь', () => {
    // оглавление с одним файлом, который «разворачивается» в 4 ГБ - 2
    const name = 'a.xml';
    const entry = new Uint8Array(46 + name.length);
    const entryView = new DataView(entry.buffer);
    entryView.setUint32(0, 0x02014b50, true);
    entryView.setUint32(24, 0xfffffffe, true);
    entryView.setUint16(28, name.length, true);
    entry.set(new TextEncoder().encode(name), 46);
    const end = new Uint8Array(22);
    const endView = new DataView(end.buffer);
    endView.setUint32(0, 0x06054b50, true);
    endView.setUint16(10, 1, true);
    endView.setUint32(12, entry.length, true);
    endView.setUint32(16, 0, true);
    const zip = new Uint8Array([...entry, ...end]);

    expect(unpackedSize(zip)).toBe(0xfffffffe);
  });
});

describe('пределы', () => {
  it('файл больше 5 МиБ', async () => {
    const big = file([new Uint8Array(5 * 1024 * 1024 + 1)], 'a.csv');

    await expect(readTable(big)).rejects.toThrow(/5 МиБ/);
  });

  it('пустой файл и файл без строк', async () => {
    await expect(readTable(csv(''))).rejects.toThrow(/пустой/);
    await expect(readTable(csv('\n\n'))).rejects.toThrow(/нет данных/);
    await expect(readTable(csv('Имя;Фамилия\n'))).rejects.toThrow(/только заголовки/);
  });

  it('1000 строк можно, 1001 нельзя', async () => {
    const lines = (count: number) =>
      'Имя\n' + Array.from({ length: count }, (_, index) => `Гость${index}`).join('\n');

    expect((await readTable(csv(lines(1000)))).rows).toHaveLength(1000);
    await expect(readTable(csv(lines(1001)))).rejects.toThrow(/1001 строк/);
  });

  it('больше 30 колонок', async () => {
    const wide = (count: number) =>
      Array.from({ length: count }, (_, index) => `К${index}`).join(';') +
      '\n' +
      Array.from({ length: count }, () => 'x').join(';');

    expect((await readTable(csv(wide(30)))).headers).toHaveLength(30);
    await expect(readTable(csv(wide(31)))).rejects.toThrow(/30 колонок/);
  });

  it('пустые колонки справа не считаются', async () => {
    const table = await readTable(csv('Имя;Фамилия;;;\nИван;Петров;;;\n'));

    expect(table.headers).toEqual(['Имя', 'Фамилия']);
  });

  it('неизвестное расширение', async () => {
    await expect(readTable(file(['Имя'], 'a.pdf'))).rejects.toThrow(/\.xlsx или \.csv/);
  });

  it('большая таблица из 1000 строк в XLSX читается', async () => {
    const rows = [
      ['Семья', 'Имя'],
      ...Array.from({ length: 1000 }, (_, index) => [`Семья${index}`, `Гость${index}`]),
    ];

    const table = await readTable(await xlsx(rows));

    expect(table.rows).toHaveLength(1000);
    expect(table.rows.at(-1)).toEqual({ row: 1001, cells: ['Семья999', 'Гость999'] });
  });
});

describe('сопоставление колонок', () => {
  it('узнаёт русские и английские названия', () => {
    expect(guessMapping(['First Name', 'Surname', 'E-mail', 'Phone', 'Language'])).toEqual([
      'firstName',
      'lastName',
      'email',
      'phone',
      'locale',
    ]);
    expect(guessMapping([' ИМЯ ', 'Ребёнок', 'Плюс один', 'Почта', 'Заметки'])).toEqual([
      'firstName',
      'isChild',
      'plusOne',
      'email',
      'guestNotes',
    ]);
  });

  it('«+1» и лишние колонки; ФИО не угадывается', () => {
    expect(guessMapping(['ФИО', '+1', 'Стол'])).toEqual([null, 'plusOne', null]);
  });

  it('дубли заголовков: поле берёт первую колонку, вторая неопознанная', () => {
    expect(guessMapping(['Имя', 'Имя', 'Фамилия'])).toEqual(['firstName', null, 'lastName']);
  });

  it('дубли при ручном выборе и недостающее имя находятся', () => {
    expect(duplicateFields(['firstName', 'firstName', null])).toEqual(['firstName']);
    expect(missingFields(['lastName'])).toEqual(['firstName']);
    expect(missingFields(['firstName'])).toEqual([]);
  });

  it('строки запроса: пустые отбрасываются, длинные ячейки обрезаются, номера сохраняются', () => {
    const table = {
      headers: ['Имя', 'Заметки'],
      rows: [
        { row: 2, cells: ['Иван', ''] },
        { row: 3, cells: ['', ''] },
        { row: 4, cells: ['Мария', 'я'.repeat(5000)] },
      ],
    };

    const rows = toImportRows(table, ['firstName', 'guestNotes']);

    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({ row: 2, firstName: 'Иван' });
    expect(rows[1]!.row).toBe(4);
    expect(rows[1]!.guestNotes).toHaveLength(1001);
  });

  it('невыбранная колонка в запрос не попадает', () => {
    const table = { headers: ['Имя', 'Стол'], rows: [{ row: 2, cells: ['Иван', '5'] }] };

    expect(toImportRows(table, ['firstName', null])).toEqual([{ row: 2, firstName: 'Иван' }]);
  });
});

describe('собранные файлы', () => {
  it('CSV шаблона читается обратно', async () => {
    const blob = buildCsv(TEMPLATE_ROWS);
    const table = await readTable(file([blob], 'шаблон.csv'));

    expect(table.headers).toEqual(TEMPLATE_ROWS[0]);
    expect(table.rows).toHaveLength(TEMPLATE_ROWS.length - 1);
    expect(table.rows[0]!.cells[6]).toBe('+000 00 000-00-01');
  });
});
