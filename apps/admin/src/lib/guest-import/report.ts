import type { GuestImportReport } from '@wedding/contracts';

const plural = (count: number, one: string, few: string, many: string) => {
  const rest = count % 100;
  if (rest >= 11 && rest <= 14) return many;
  const last = count % 10;
  return last === 1 ? one : last >= 2 && last <= 4 ? few : many;
};

export const guestsWord = (count: number) => plural(count, 'гость', 'гостя', 'гостей');
export const familiesWord = (count: number) => plural(count, 'семья', 'семьи', 'семей');
export const rowsWord = (count: number) => plural(count, 'строка', 'строки', 'строк');

// Сколько строк файла не будет добавлено: повторы и строки с ошибками (строка с двумя ошибками — одна)
export const skippedRows = ({ duplicates, errors }: GuestImportReport) =>
  duplicates.length + new Set(errors.map(({ row }) => row)).size;
