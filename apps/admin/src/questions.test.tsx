import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { MeResponse, Question, Wedding } from '@wedding/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  defaultWedding,
  failure,
  json,
  meAs,
  renderAt,
  stubApi,
  unreachable,
  WEDDING_ID,
} from '@/test-utils';

const API = `/api/weddings/${WEDDING_ID}`;
const PAGE = `/weddings/${WEDDING_ID}/questions`;
const ME = 'GET /api/auth/me';
const WEDDING = `GET ${API}`;
const LIST = `GET ${API}/questions`;

const question = (id: string, over: Partial<Question> = {}): Question => ({
  id,
  type: 'TEXT',
  scope: 'HOUSEHOLD',
  label: { ru: `Вопрос ${id}`, en: `Question ${id}` },
  isRequired: false,
  isActive: true,
  sortOrder: 1,
  options: [],
  hasAnswers: false,
  ...over,
});

const bilingual: Wedding = { ...defaultWedding, languages: ['ru', 'en'] };

const A = question('a');
const B = question('b', { isRequired: true, hasAnswers: true });
const C = question('c', { isActive: false });

function open({
  questions = [A, B, C],
  wedding = bilingual,
  me = meAs('PLANNER'),
  extra = {},
}: {
  questions?: Question[];
  wedding?: Wedding;
  me?: MeResponse;
  extra?: Parameters<typeof stubApi>[0];
} = {}) {
  const api = stubApi({
    [ME]: json(me),
    [WEDDING]: json(wedding),
    [LIST]: json(questions),
    ...extra,
  });
  renderAt(PAGE);
  return api;
}

const button = (name: string | RegExp) => screen.findByRole('button', { name });
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Анкета: состояния страницы', () => {
  it('пустой список объясняет, что вопросов нет', async () => {
    open({ questions: [] });

    expect(await screen.findByText('Вопросов пока нет')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Добавить вопрос' })).toBeInTheDocument();
  });

  it('когда API недоступен, предлагает повторить', async () => {
    open({ extra: { [LIST]: unreachable } });

    expect(await screen.findByText('API недоступен')).toBeInTheDocument();
  });

  it('без права на настройки вкладки и страницы нет', async () => {
    const me = meAs('PLANNER');
    me.weddings[0]!.permissions = ['wedding.view', 'guests.view'];
    open({ me });

    expect(await screen.findByRole('alert')).toHaveTextContent('Нет доступа');
    expect(screen.queryByRole('link', { name: 'Анкета' })).not.toBeInTheDocument();
  });

  it('показывает вопросы с типом, областью и пометками', async () => {
    open();

    const card = async (name: string) =>
      (await screen.findByRole('heading', { name })).closest('[data-slot="card"]');
    expect(await card('Вопрос a')).toHaveTextContent(
      'Короткий текст · Один ответ от семьи · необязательный',
    );
    expect(await card('Вопрос b')).toHaveTextContent('обязательный');
    expect(await card('Вопрос c')).toHaveTextContent('выключен: гости его не видят');
  });

  it('у вопроса с ответами нет «Удалить», есть пояснение', async () => {
    open();

    await screen.findByRole('heading', { name: 'Вопрос b' });
    expect(screen.queryByRole('button', { name: 'Удалить: Вопрос b' })).not.toBeInTheDocument();
    expect(screen.getByText(/Есть ответы: удалить нельзя/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Удалить: Вопрос a' })).toBeInTheDocument();
  });
});

describe('Анкета: порядок', () => {
  it('«Выше» и «Ниже» меняют порядок и отправляют полный список', async () => {
    const api = open({ extra: { [`POST ${API}/questions/reorder`]: json([B, A, C]) } });

    fireEvent.click(await button('Выше: Вопрос b'));
    // после изменения список перечитывается уже в новом порядке
    api.handlers[LIST] = json([B, A, C]);

    await waitFor(async () =>
      expect(await api.sent(`POST ${API}/questions/reorder`)).toEqual({
        questionIds: ['b', 'a', 'c'],
      }),
    );

    fireEvent.click(await button('Ниже: Вопрос a'));
    await waitFor(async () =>
      expect(await api.sent(`POST ${API}/questions/reorder`)).toEqual({
        questionIds: ['b', 'c', 'a'],
      }),
    );
  });

  it('у крайних вопросов нет лишнего хода', async () => {
    open();

    expect(await button('Выше: Вопрос a')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Ниже: Вопрос c' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Ниже: Вопрос a' })).toBeEnabled();
  });

  it('отказ API показывается', async () => {
    open({ extra: { [`POST ${API}/questions/reorder`]: failure(400) } });

    fireEvent.click(await button('Ниже: Вопрос a'));

    expect(await screen.findByRole('alert')).toHaveTextContent('Проверьте тексты');
  });
});

describe('Анкета: включение, выключение и удаление', () => {
  it('выключает и включает вопрос', async () => {
    const api = open({
      extra: { [`PATCH ${API}/questions/a`]: json(A), [`PATCH ${API}/questions/c`]: json(C) },
    });

    fireEvent.click(await button('Выключить: Вопрос a'));
    await waitFor(async () =>
      expect(await api.sent(`PATCH ${API}/questions/a`)).toEqual({ isActive: false }),
    );

    fireEvent.click(await button('Включить: Вопрос c'));
    await waitFor(async () =>
      expect(await api.sent(`PATCH ${API}/questions/c`)).toEqual({ isActive: true }),
    );
  });

  it('удаляет только после подтверждения', async () => {
    const api = open({
      extra: { [`DELETE ${API}/questions/a`]: () => new Response(null, { status: 204 }) },
    });

    fireEvent.click(await button('Удалить: Вопрос a'));
    const dialog = await screen.findByRole('dialog');
    expect(api.requests.some(({ method }) => method === 'DELETE')).toBe(false);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }));

    await waitFor(() => expect(api.requests.some(({ method }) => method === 'DELETE')).toBe(true));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('если ответы появились раньше удаления, объясняет это', async () => {
    open({ extra: { [`DELETE ${API}/questions/a`]: failure(409) } });

    fireEvent.click(await button('Удалить: Вопрос a'));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Удалить' }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('можно только выключить');
  });
});

describe('Анкета: новый вопрос', () => {
  it('создаёт вопрос с текстом на каждом языке свадьбы', async () => {
    const api = open({ extra: { [`POST ${API}/questions`]: json(A, 201) } });

    fireEvent.click(await button('Добавить вопрос'));
    await screen.findByRole('dialog');
    type('Вопрос, Русский (ru) — основной', ' Что вы пьёте? ');
    type('Вопрос, Английский (en)', 'What do you drink?');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Обязательный вопрос' }));
    fireEvent.click(await button('Добавить'));

    await waitFor(async () =>
      expect(await api.sent(`POST ${API}/questions`)).toEqual({
        type: 'TEXT',
        scope: 'HOUSEHOLD',
        label: { ru: 'Что вы пьёте?', en: 'What do you drink?' },
        isRequired: true,
      }),
    );
  });

  it('без текста на основном языке не отправляется и переводит фокус на поле', async () => {
    const api = open();

    fireEvent.click(await button('Добавить вопрос'));
    await screen.findByRole('dialog');
    type('Вопрос, Английский (en)', 'Only english');
    fireEvent.click(await button('Добавить'));

    expect(await screen.findByText(/Нужен текст на основном языке: Русский/)).toBeInTheDocument();
    expect(screen.getByLabelText('Вопрос, Русский (ru) — основной')).toHaveFocus();
    expect(api.requests.some(({ method }) => method === 'POST')).toBe(false);
  });

  it('вопрос о госте с выбором: варианты на каждом языке', async () => {
    const api = open({ extra: { [`POST ${API}/questions`]: json(A, 201) } });

    fireEvent.click(await button('Добавить вопрос'));
    await screen.findByRole('dialog');
    type('Тип ответа', 'MULTIPLE_CHOICE');
    type('Кто отвечает', 'GUEST');
    type('Вопрос, Русский (ru) — основной', 'Напитки');
    fireEvent.click(await button('Добавить вариант'));
    fireEvent.click(await button('Добавить вариант'));
    type('Вариант 1, Русский (ru)', 'Вино');
    type('Вариант 1, Английский (en)', 'Wine');
    type('Вариант 2, Русский (ru)', 'Сок');
    fireEvent.click(await button('Добавить'));

    await waitFor(async () =>
      expect(await api.sent(`POST ${API}/questions`)).toEqual({
        type: 'MULTIPLE_CHOICE',
        scope: 'GUEST',
        label: { ru: 'Напитки' },
        isRequired: false,
        options: [{ label: { ru: 'Вино', en: 'Wine' } }, { label: { ru: 'Сок' } }],
      }),
    );
  });

  it('у вопроса с выбором нужно не меньше двух вариантов', async () => {
    const api = open();

    fireEvent.click(await button('Добавить вопрос'));
    await screen.findByRole('dialog');
    type('Тип ответа', 'SINGLE_CHOICE');
    type('Вопрос, Русский (ru) — основной', 'Горячее');
    fireEvent.click(await button('Добавить вариант'));
    type('Вариант 1, Русский (ru)', 'Мясо');
    fireEvent.click(await button('Добавить'));

    expect(await screen.findByText(/не меньше двух вариантов/)).toBeInTheDocument();
    expect(api.requests.some(({ method }) => method === 'POST')).toBe(false);
  });

  it('вариант без текста на основном языке не отправляется', async () => {
    const api = open();

    fireEvent.click(await button('Добавить вопрос'));
    await screen.findByRole('dialog');
    type('Тип ответа', 'SINGLE_CHOICE');
    type('Вопрос, Русский (ru) — основной', 'Горячее');
    fireEvent.click(await button('Добавить вариант'));
    fireEvent.click(await button('Добавить вариант'));
    type('Вариант 1, Русский (ru)', 'Мясо');
    fireEvent.click(await button('Добавить'));

    expect(await screen.findByText(/У каждого варианта нужен текст/)).toBeInTheDocument();
    expect(screen.getByLabelText('Вариант 2, Русский (ru)')).toHaveFocus();
    expect(api.requests.some(({ method }) => method === 'POST')).toBe(false);
  });

  it('убранный вариант не отправляется', async () => {
    const api = open({ extra: { [`POST ${API}/questions`]: json(A, 201) } });

    fireEvent.click(await button('Добавить вопрос'));
    await screen.findByRole('dialog');
    type('Тип ответа', 'SINGLE_CHOICE');
    type('Вопрос, Русский (ru) — основной', 'Горячее');
    for (let i = 0; i < 3; i += 1) fireEvent.click(await button('Добавить вариант'));
    type('Вариант 1, Русский (ru)', 'Мясо');
    type('Вариант 2, Русский (ru)', 'Лишний');
    type('Вариант 3, Русский (ru)', 'Рыба');
    fireEvent.click(await button('Убрать вариант 2'));
    fireEvent.click(await button('Добавить'));

    await waitFor(async () =>
      expect(await api.sent(`POST ${API}/questions`)).toMatchObject({
        options: [{ label: { ru: 'Мясо' } }, { label: { ru: 'Рыба' } }],
      }),
    );
  });

  it('ошибка API показывается в окне, окно остаётся', async () => {
    open({ extra: { [`POST ${API}/questions`]: failure(409) } });

    fireEvent.click(await button('Добавить вопрос'));
    await screen.findByRole('dialog');
    type('Вопрос, Русский (ru) — основной', 'Что-то');
    fireEvent.click(await button('Добавить'));

    expect(await screen.findByRole('dialog')).toHaveTextContent('Не получилось');
  });

  it('при одном языке свадьбы поле только одно', async () => {
    open({ wedding: defaultWedding });

    fireEvent.click(await button('Добавить вопрос'));
    await screen.findByRole('dialog');

    expect(screen.getByLabelText('Вопрос, Русский (ru) — основной')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Английский/)).not.toBeInTheDocument();
  });
});

describe('Анкета: изменение вопроса', () => {
  const choice = question('d', {
    type: 'SINGLE_CHOICE',
    scope: 'GUEST',
    label: { ru: 'Горячее', en: 'Main' },
    options: [
      { value: 'meat', label: { ru: 'Мясо', en: 'Meat' } },
      { value: 'fish', label: { ru: 'Рыба' } },
    ],
  });

  it('показывает тексты и не даёт менять тип и область', async () => {
    open({ questions: [choice] });

    fireEvent.click(await button('Изменить: Горячее'));
    await screen.findByRole('dialog');

    expect(screen.getByLabelText('Вопрос, Русский (ru) — основной')).toHaveValue('Горячее');
    expect(screen.getByLabelText('Вариант 1, Английский (en)')).toHaveValue('Meat');
    expect(screen.queryByLabelText('Тип ответа')).not.toBeInTheDocument();
    expect(screen.getByText(/Тип и область после создания не меняются/)).toBeInTheDocument();
  });

  it('сохраняет значения существующих вариантов, чтобы ответы не потерялись', async () => {
    const api = open({
      questions: [choice],
      extra: { [`PATCH ${API}/questions/d`]: json(choice) },
    });

    fireEvent.click(await button('Изменить: Горячее'));
    await screen.findByRole('dialog');
    type('Вариант 1, Русский (ru)', 'Говядина');
    fireEvent.click(await button('Добавить вариант'));
    type('Вариант 3, Русский (ru)', 'Овощи');
    fireEvent.click(await button('Сохранить'));

    await waitFor(async () =>
      expect(await api.sent(`PATCH ${API}/questions/d`)).toEqual({
        label: { ru: 'Горячее', en: 'Main' },
        isRequired: false,
        options: [
          { value: 'meat', label: { ru: 'Говядина', en: 'Meat' } },
          { value: 'fish', label: { ru: 'Рыба' } },
          { label: { ru: 'Овощи' } },
        ],
      }),
    );
  });

  it('у вопроса без вариантов варианты не отправляются', async () => {
    const api = open({ extra: { [`PATCH ${API}/questions/a`]: json(A) } });

    fireEvent.click(await button('Изменить: Вопрос a'));
    await screen.findByRole('dialog');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Обязательный вопрос' }));
    fireEvent.click(await button('Сохранить'));

    await waitFor(async () =>
      expect(await api.sent(`PATCH ${API}/questions/a`)).toEqual({
        label: { ru: 'Вопрос a', en: 'Question a' },
        isRequired: true,
      }),
    );
  });
});
