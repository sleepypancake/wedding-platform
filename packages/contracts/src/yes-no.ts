const YES = new Set(['да', 'yes', 'y', 'true', '1', '+']);
const NO = new Set(['нет', 'no', 'n', 'false', '0', '-']);

// Значение ячейки таблицы как «да / нет». Пустая ячейка — «нет». Непонятное значение
// (опечатка, «может быть») — null: строка с ним получает ошибку, а не угадывается.
export function parseYesNo(value: string | null | undefined): boolean | null {
  const text = (value ?? '').trim().toLowerCase();
  if (text === '' || NO.has(text)) return false;

  return YES.has(text) ? true : null;
}
