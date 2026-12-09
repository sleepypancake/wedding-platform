import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { GuestImportReport } from '@wedding/contracts';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  failure,
  json,
  meAs,
  renderAt,
  stubApi,
  unreachable,
  WEDDING_ID,
  type Reply,
} from '@/test-utils';

const API = `/api/weddings/${WEDDING_ID}`;
const LIST = `GET ${API}/households`;
const PREVIEW = `POST ${API}/guests/import/preview`;
const APPLY = `POST ${API}/guests/import`;
const PAGE = `/weddings/${WEDDING_ID}/guests`;
const ME = 'GET /api/auth/me';

const report = (data: Partial<GuestImportReport> = {}): GuestImportReport => ({
  rows: 5,
  newHouseholds: 2,
  newGuests: 3,
  guestsInExistingHouseholds: 0,
  duplicates: [],
  errors: [],
  warnings: [],
  limitMessage: null,
  ...data,
});

const FILE =
  'Семья;Имя;Фамилия;Ребёнок\nПетровы;Иван;Петров;нет\nПетровы;Саша;;да\n;Анна;Лопатина;\n';

const csv = (text = FILE, name = 'guests.csv') => new File([text], name, { type: 'text/csv' });

const baseApi = (replies: Record<string, Reply> = {}) =>
  stubApi({ [ME]: json(meAs('COUPLE')), [LIST]: json([]), ...replies });

async function openDialog() {
  fireEvent.click(await screen.findByRole('button', { name: 'Импорт' }));
  return screen.findByRole('dialog');
}

function choose(file: File) {
  fireEvent.change(screen.getByLabelText('Файл со списком гостей'), { target: { files: [file] } });
}

async function toColumns(file = csv()) {
  const dialog = await openDialog();
  choose(file);
  await within(dialog).findByText('Что в каких колонках');
  return dialog;
}

async function toCheck(file = csv()) {
  const dialog = await toColumns(file);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Проверить' }));
  await within(dialog).findByText('Проверьте, что добавится');
  return dialog;
}

// Первый тест файла иначе платит за первую подгрузку (преобразование) страницы, окна и
// библиотеки таблиц и местами не укладывается в 5 секунд; прогреваем это до тестов
beforeAll(async () => {
  await Promise.all([
    import('papaparse'),
    import('read-excel-file/universal-single-thread'),
    import('@/pages/wedding/guests-page'),
    import('@/pages/wedding/import-dialog'),
  ]);
}, 60_000);

beforeEach(() => {
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:test'), revokeObjectURL: vi.fn() }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Импорт гостей: кнопка и права', () => {
  it('у того, кто может править гостей, есть кнопка «Импорт»', async () => {
    baseApi();
    renderAt(PAGE);

    expect(await screen.findByRole('button', { name: 'Импорт' })).toBeEnabled();
  });

  it('без права править гостей кнопки нет', async () => {
    const me = meAs('PLANNER');
    me.weddings[0]!.permissions = ['wedding.view', 'guests.view'];
    stubApi({ [ME]: json(me), [LIST]: json([]) });
    renderAt(PAGE);

    expect(await screen.findByText('Гостей пока нет')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Импорт' })).not.toBeInTheDocument();
  });
});

describe('Импорт гостей: файл', () => {
  it('первый шаг: подсказка о пределах, шаблоны и выбор файла', async () => {
    baseApi();
    renderAt(PAGE);

    const dialog = await openDialog();

    expect(within(dialog).getByText('Шаг 1 из 4: Файл')).toBeInTheDocument();
    expect(within(dialog).getByText(/до 5 МиБ, до 1000 строк и 30 колонок/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Скачать шаблон XLSX' })).toBeEnabled();
    expect(within(dialog).getByLabelText('Файл со списком гостей')).toHaveAttribute('type', 'file');
  });

  it('шаблон CSV скачивается с вымышленными примерами', async () => {
    baseApi();
    renderAt(PAGE);
    const dialog = await openDialog();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Скачать шаблон CSV' }));

    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalledTimes(1));
    const blob = vi.mocked(URL.createObjectURL).mock.calls[0]![0] as Blob;
    const text = await blob.text();
    expect(text).toContain(
      'Семья;Имя;Фамилия;Ребёнок;+1;Email;Телефон;Язык;Заметки гостя;Заметки семьи',
    );
    expect(text).toContain('example.test');
  });

  it('шаблон XLSX скачивается', async () => {
    baseApi();
    renderAt(PAGE);
    const dialog = await openDialog();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Скачать шаблон XLSX' }));

    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalledTimes(1));
    expect((vi.mocked(URL.createObjectURL).mock.calls[0]![0] as Blob).size).toBeGreaterThan(0);
  });

  it.each([
    ['пустой файл', csv('', 'a.csv'), /пустой/],
    ['файл не того формата', new File(['x'], 'a.pdf'), /\.xlsx или \.csv/],
    ['только заголовки', csv('Имя;Фамилия\n'), /только заголовки/],
    ['битый XLSX', new File(['просто текст'], 'a.xlsx'), /не похож на XLSX/],
  ])('%s: ошибка понятным языком, остаёмся на первом шаге', async (_name, file, message) => {
    baseApi();
    renderAt(PAGE);
    const dialog = await openDialog();

    choose(file);

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(message);
    expect(within(dialog).getByText('Шаг 1 из 4: Файл')).toBeInTheDocument();
  });

  it('Отмена закрывает окно', async () => {
    baseApi();
    renderAt(PAGE);
    const dialog = await openDialog();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('Импорт гостей: колонки', () => {
  it('подбирает поля по названиям и показывает пример значения', async () => {
    baseApi();
    renderAt(PAGE);

    const dialog = await toColumns();

    expect(within(dialog).getByText('Шаг 2 из 4: Колонки')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Колонка 1: «Семья»')).toHaveValue('household');
    expect(within(dialog).getByLabelText('Колонка 2: «Имя»')).toHaveValue('firstName');
    expect(within(dialog).getByLabelText('Колонка 4: «Ребёнок»')).toHaveValue('isChild');
    expect(within(dialog).getByText('Например: Петровы')).toBeInTheDocument();
  });

  it('фокус переходит на заголовок шага', async () => {
    baseApi();
    renderAt(PAGE);

    const dialog = await toColumns();

    await waitFor(() =>
      expect(within(dialog).getByRole('heading', { name: 'Что в каких колонках' })).toHaveFocus(),
    );
  });

  it('неопознанные колонки не загружаются, об этом сказано', async () => {
    baseApi();
    renderAt(PAGE);

    const dialog = await toColumns(csv('Имя;Стол\nИван;5\n'));

    expect(within(dialog).getByLabelText('Колонка 2: «Стол»')).toHaveValue('');
    expect(within(dialog).getByText('Не будут загружены колонки: Стол')).toBeInTheDocument();
  });

  it('без колонки с именем не даёт идти дальше', async () => {
    const api = baseApi();
    renderAt(PAGE);
    const dialog = await toColumns(csv('Гость;Фамилия\nИван Петров;Петров\n'));

    fireEvent.click(within(dialog).getByRole('button', { name: 'Проверить' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Выберите колонку для поля «Имя»',
    );
    expect(api.requests.some(({ url }) => url.endsWith('/preview'))).toBe(false);
  });

  it('колонку «ФИО» можно вручную сопоставить с «Имя»', async () => {
    const api = baseApi({ [PREVIEW]: json(report()) });
    renderAt(PAGE);
    const dialog = await toColumns(csv('ФИО\nИван Петров\n'));

    fireEvent.change(within(dialog).getByLabelText('Колонка 1: «ФИО»'), {
      target: { value: 'firstName' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Проверить' }));

    // при параллельном прогоне всех тестов разбор файла и запрос идут дольше секунды
    await within(dialog).findByText('Проверьте, что добавится', undefined, { timeout: 5000 });
    expect(await api.sent(PREVIEW)).toEqual({ rows: [{ row: 2, firstName: 'Иван Петров' }] });
  });

  it('одно поле в двух колонках — ошибка', async () => {
    baseApi();
    renderAt(PAGE);
    const dialog = await toColumns(csv('Имя;Фамилия\nИван;Петров\n'));

    fireEvent.change(within(dialog).getByLabelText('Колонка 2: «Фамилия»'), {
      target: { value: 'firstName' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Проверить' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'выбрано в нескольких колонках',
    );
  });

  it('«Назад» возвращает к выбору файла', async () => {
    baseApi();
    renderAt(PAGE);
    const dialog = await toColumns();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Назад' }));

    expect(await within(dialog).findByText('Выберите файл со списком гостей')).toBeInTheDocument();
  });

  it.each([
    ['нет ответа', unreachable, 'API недоступен'],
    ['отказ в доступе', failure(403), 'Недостаточно прав'],
    ['таблица слишком велика', failure(413), 'слишком большая'],
  ])('проверка не удалась (%s): сообщение, можно повторить', async (_name, reply, message) => {
    baseApi({ [PREVIEW]: reply });
    renderAt(PAGE);
    const dialog = await toColumns();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Проверить' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(message);
    expect(within(dialog).getByRole('button', { name: 'Проверить' })).toBeEnabled();
  });
});

describe('Импорт гостей: проверка и добавление', () => {
  it('отправляет строки с номерами как в файле', async () => {
    const api = baseApi({ [PREVIEW]: json(report()) });
    renderAt(PAGE);

    await toCheck();

    expect(await api.sent(PREVIEW)).toEqual({
      rows: [
        { row: 2, household: 'Петровы', firstName: 'Иван', lastName: 'Петров', isChild: 'нет' },
        { row: 3, household: 'Петровы', firstName: 'Саша', isChild: 'да' },
        { row: 4, firstName: 'Анна', lastName: 'Лопатина' },
      ],
    });
  });

  it('показывает числа и ошибки с номерами строк', async () => {
    baseApi({
      [PREVIEW]: json(
        report({
          duplicates: [{ row: 4, message: 'Такой гость уже есть в списке' }],
          errors: [
            { row: 3, message: '«Ребёнок»: не понятно значение «дп», нужно да или нет' },
            { row: 3, message: 'Не указано имя' },
            { row: 7, message: 'Не указано имя' },
          ],
          warnings: [{ row: 2, message: '«+1» снят: в семье больше одного человека' }],
          guestsInExistingHouseholds: 1,
        }),
      ),
    });
    renderAt(PAGE);

    const dialog = await toCheck();

    const summary = within(dialog).getByLabelText('Итог проверки');
    expect(within(summary).getByText('Новых семей').nextSibling).toHaveTextContent('2');
    expect(within(summary).getByText('Новых гостей').nextSibling).toHaveTextContent('3');
    expect(within(summary).getByText('Повторов').nextSibling).toHaveTextContent('1');
    expect(within(summary).getByText('Строк с ошибками').nextSibling).toHaveTextContent('2');
    expect(within(dialog).getByText(/1 добавим в уже внесённые семьи/)).toBeInTheDocument();

    const errors = within(dialog).getByRole('region', { name: 'Строки с ошибками' });
    expect(errors.querySelectorAll('tbody tr')).toHaveLength(3);
    expect(within(errors).getByText(/не понятно значение «дп»/)).toBeInTheDocument();
    expect(within(dialog).getByText('Повторы: 1')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Добавить 3, пропустить 3' })).toBeEnabled();
  });

  it('без повторов и ошибок кнопка просто «Добавить N»', async () => {
    baseApi({ [PREVIEW]: json(report()) });
    renderAt(PAGE);

    const dialog = await toCheck();

    expect(within(dialog).getByRole('button', { name: 'Добавить 3' })).toBeEnabled();
    expect(within(dialog).queryByText('Строки с ошибками')).not.toBeInTheDocument();
  });

  it('добавляет и показывает результат; список гостей перечитывается', async () => {
    const api = baseApi({
      [PREVIEW]: json(report()),
      [APPLY]: json({ applied: true, report: report({ guestsInExistingHouseholds: 1 }) }),
    });
    renderAt(PAGE);
    const dialog = await toCheck();
    const listCalls = () =>
      api.requests.filter(({ method, url }) => method === 'GET' && url.endsWith('/households'))
        .length;
    const before = listCalls();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Добавить 3' }));

    expect(await within(dialog).findByText('Гости добавлены')).toBeInTheDocument();
    expect(
      within(dialog).getByText(/Добавлено 3 гостя в 2 новых семьи, ещё 1 — в уже внесённые семьи/),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/состав изменился/)).toBeInTheDocument();
    expect(await api.sent(APPLY)).toMatchObject({ expected: { households: 2, guests: 3 } });
    await waitFor(() => expect(listCalls()).toBeGreaterThan(before));

    fireEvent.click(within(dialog).getByRole('button', { name: 'Готово' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('если список изменился, показывает новый отчёт и просит подтвердить ещё раз', async () => {
    const api = baseApi({
      [PREVIEW]: json(report()),
      [APPLY]: json({
        applied: false,
        report: report({
          newHouseholds: 1,
          newGuests: 2,
          duplicates: [{ row: 4, message: 'Такой гость уже есть в списке' }],
        }),
      }),
    });
    renderAt(PAGE);
    const dialog = await toCheck();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Добавить 3' }));

    expect(await within(dialog).findByText(/список гостей изменился/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Добавить 2, пропустить 1' })).toBeEnabled();

    api.handlers[APPLY] = json({
      applied: true,
      report: report({ newHouseholds: 1, newGuests: 2 }),
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Добавить 2, пропустить 1' }));
    expect(await within(dialog).findByText('Гости добавлены')).toBeInTheDocument();
    expect(await api.sent(APPLY)).toMatchObject({ expected: { households: 1, guests: 2 } });
  });

  it('предел списка: кнопка закрыта, причина названа', async () => {
    baseApi({
      [PREVIEW]: json(
        report({
          limitMessage:
            'Не больше 1000 гостей на свадьбу: внесено 999, из файла добавилось бы ещё 3',
        }),
      ),
    });
    renderAt(PAGE);

    const dialog = await toCheck();

    expect(within(dialog).getByRole('alert')).toHaveTextContent('Не больше 1000 гостей на свадьбу');
    expect(within(dialog).getByRole('button', { name: 'Добавить 3' })).toBeDisabled();
  });

  it('добавлять нечего: повторный файл', async () => {
    baseApi({
      [PREVIEW]: json(
        report({
          newHouseholds: 0,
          newGuests: 0,
          duplicates: [
            { row: 2, message: 'Такой гость уже есть в семье' },
            { row: 3, message: 'Такой гость уже есть в семье' },
          ],
        }),
      ),
    });
    renderAt(PAGE);

    const dialog = await toCheck();
    expect(within(dialog).getByText(/Добавлять нечего/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Добавить 0, пропустить 2' })).toBeDisabled();
  });

  it('ошибка сети при добавлении: сообщение, кнопка снова доступна', async () => {
    baseApi({ [PREVIEW]: json(report()), [APPLY]: unreachable });
    renderAt(PAGE);
    const dialog = await toCheck();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Добавить 3' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('API недоступен');
    expect(within(dialog).getByRole('button', { name: 'Добавить 3' })).toBeEnabled();
  });

  it('«Назад» с проверки возвращает к колонкам с теми же выбранными полями', async () => {
    baseApi({ [PREVIEW]: json(report()) });
    renderAt(PAGE);
    const dialog = await toCheck();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Назад' }));

    expect(await within(dialog).findByText('Что в каких колонках')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Колонка 2: «Имя»')).toHaveValue('firstName');
  });
});
