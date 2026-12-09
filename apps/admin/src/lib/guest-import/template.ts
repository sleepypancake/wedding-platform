import { IMPORT_FIELDS } from '@wedding/contracts';
import { FIELD_LABELS } from './columns';
import { buildCsv, buildXlsx, downloadFile, type Cells } from '@/lib/table-file';

// Заголовки совпадают с выгрузкой гостей: выгруженный файл можно загрузить обратно (ADR-04)
export const HEADER_ROW: string[] = IMPORT_FIELDS.map((field) => FIELD_LABELS[field]);

// Вымышленные примеры: настоящих имён и контактов в шаблоне нет
export const TEMPLATE_ROWS: Cells = [
  HEADER_ROW,
  [
    'Ивановы',
    'Иван',
    'Иванов',
    '',
    '',
    'family@example.test',
    '+000 00 000-00-01',
    'ru',
    '',
    'Стол у окна',
  ],
  ['Ивановы', 'Мария', 'Иванова', '', '', '', '', '', 'Не ест рыбу', ''],
  ['Ивановы', 'Саша', 'Иванов', 'да', '', '', '', '', '', ''],
  ['', 'Анна', 'Петрова', '', 'да', 'test-user@example.test', '+000 00 000-00-02', 'en', '', ''],
  ['', 'Олег', 'Сидоров', '', '', '', '', '', 'Вегетарианец', ''],
];

const TEMPLATE_NAME = 'Шаблон списка гостей';

export async function downloadTemplate(format: 'xlsx' | 'csv'): Promise<void> {
  if (format === 'csv') {
    downloadFile(`${TEMPLATE_NAME}.csv`, buildCsv(TEMPLATE_ROWS));
    return;
  }

  downloadFile(
    `${TEMPLATE_NAME}.xlsx`,
    await buildXlsx([
      {
        name: 'Гости',
        rows: TEMPLATE_ROWS,
        widths: [16, 14, 16, 10, 6, 26, 20, 8, 24, 20],
      },
    ]),
  );
}
