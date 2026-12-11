import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { HouseholdResponse, MeResponse, ResponsesOverview, Wedding } from '@wedding/contracts';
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
const PAGE = `/weddings/${WEDDING_ID}/responses`;
const ME = 'GET /api/auth/me';
const WEDDING = `GET ${API}`;
const RESPONSES = `GET ${API}/responses`;

const Q_DIET = '33333333-3333-4333-8333-333333333333';
const Q_SONG = '44444444-4444-4444-8444-444444444444';
const Q_OLD = '55555555-5555-4555-8555-555555555555';

const guest = (
  guestId: string,
  firstName: string,
  attendance: 'ACCEPTED' | 'DECLINED' | null,
  extra: Partial<HouseholdResponse['guests'][number]> = {},
): HouseholdResponse['guests'][number] => ({
  guestId,
  firstName,
  lastName: null,
  isChild: false,
  attendance,
  plusOneAllowed: false,
  plusOne: false,
  plusOneName: null,
  ...extra,
});

const household = (
  id: string,
  name: string,
  guests: HouseholdResponse['guests'],
  over: Partial<HouseholdResponse> = {},
): HouseholdResponse => ({
  invitationId: `i-${id}`,
  householdId: id,
  householdName: name,
  status: 'RESPONDED',
  submittedAt: '2026-12-09T10:00:00.000Z',
  membersChanged: false,
  guests,
  answers: [],
  ...over,
});

const overview = (over: Partial<ResponsesOverview> = {}): ResponsesOverview => ({
  summary: {
    invitedGuests: 4,
    acceptedGuests: 2,
    declinedGuests: 1,
    noResponseGuests: 1,
    plusOnes: 1,
  },
  questions: [
    {
      id: Q_DIET,
      type: 'SINGLE_CHOICE',
      scope: 'GUEST',
      label: { ru: 'Что вы едите?', en: 'Food' },
      isRequired: true,
      isActive: true,
      options: [
        { value: 'meat', label: { ru: 'Мясо', en: 'Meat' } },
        { value: 'fish', label: { ru: 'Рыба' } },
      ],
    },
    {
      id: Q_SONG,
      type: 'MULTIPLE_CHOICE',
      scope: 'HOUSEHOLD',
      label: { ru: 'Музыка' },
      isRequired: false,
      isActive: true,
      options: [
        { value: 'rock', label: { ru: 'Рок' } },
        { value: 'pop', label: { ru: 'Поп' } },
      ],
    },
    {
      id: Q_OLD,
      type: 'BOOLEAN',
      scope: 'HOUSEHOLD',
      label: { ru: 'Нужен трансфер' },
      isRequired: false,
      isActive: false,
      options: [],
    },
  ],
  households: [
    household(
      'h1',
      'Семёновы',
      [
        guest('g1', 'Алёна', 'ACCEPTED', { plusOne: true, plusOneName: 'Олег' }),
        guest('g2', 'Миша', 'DECLINED', { isChild: true }),
      ],
      {
        answers: [
          { questionId: Q_DIET, guestId: 'g1', value: 'fish' },
          { questionId: Q_SONG, guestId: null, value: ['rock', 'pop'] },
          { questionId: Q_OLD, guestId: null, value: true },
        ],
      },
    ),
    household('h2', 'Орловы', [guest('g3', 'Олег', 'DECLINED')]),
    household('h3', 'Белые', [guest('g4', 'Анна', null)], {
      status: 'SENT',
      submittedAt: null,
      membersChanged: true,
    }),
  ],
  ...over,
});

const bilingual: Wedding = { ...defaultWedding, languages: ['ru', 'en'] };

function open({
  data = overview(),
  me = meAs('PLANNER'),
  extra = {},
}: { data?: ResponsesOverview; me?: MeResponse; extra?: Parameters<typeof stubApi>[0] } = {}) {
  const api = stubApi({
    [ME]: json(me),
    [WEDDING]: json(bilingual),
    [RESPONSES]: json(data),
    ...extra,
  });
  renderAt(PAGE);
  return api;
}

const card = async (name: string) =>
  within(
    (await screen.findByRole('heading', { name })).closest('[data-slot="card"]') as HTMLElement,
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Ответы: состояния страницы', () => {
  it('без приглашений подсказывает, где их создать', async () => {
    open({ data: overview({ households: [] }) });

    expect(await screen.findByText(/Приглашений пока нет/)).toBeInTheDocument();
  });

  it('когда API недоступен, предлагает повторить', async () => {
    open({ extra: { [RESPONSES]: unreachable } });

    expect(await screen.findByText('API недоступен')).toBeInTheDocument();
  });

  it('отказ API показывается как «Нет доступа»', async () => {
    open({ extra: { [RESPONSES]: failure(403) } });

    expect(await screen.findByRole('alert')).toHaveTextContent('Нет доступа');
  });

  it('без права на гостей нет ни вкладки, ни страницы', async () => {
    const me = meAs('PLANNER');
    me.weddings[0]!.permissions = ['wedding.view'];
    const api = open({ me });

    expect(await screen.findByRole('alert')).toHaveTextContent('Нет доступа');
    expect(screen.queryByRole('link', { name: 'Ответы' })).not.toBeInTheDocument();
    expect(api.requests.some(({ url }) => url.endsWith('/responses'))).toBe(false);
  });
});

describe('Ответы: сводка и семьи', () => {
  it('показывает сводку по гостям', async () => {
    open();

    const list = await screen.findByLabelText('Сводка');
    const text = list.textContent ?? '';
    expect(text).toContain('Приглашено гостей4');
    expect(text).toContain('Придут2');
    expect(text).toContain('Не придут1');
    expect(text).toContain('Не ответили1');
    expect(text).toContain('Придут с «+1»1');
  });

  it('у семьи — статус каждого гостя, «+1» и ответы на вопросы', async () => {
    open();

    const family = await card('Семёновы');
    expect(family.getByText('Алёна').closest('li')).toHaveTextContent('придёт, с парой: Олег');
    expect(family.getByText('Миша').closest('li')).toHaveTextContent('(ребёнок): не придёт');
    // у вариантов — их названия, у вопроса о госте — имя гостя
    expect(family.getByText('Что вы едите? — Алёна').nextElementSibling).toHaveTextContent('Рыба');
    expect(family.getByText('Музыка').nextElementSibling).toHaveTextContent('Рок, Поп');
    // ответ на выключенный вопрос сохраняется и виден с пометкой
    expect(
      family.getByText('Нужен трансфер (вопрос выключен)').nextElementSibling,
    ).toHaveTextContent('Да');
  });

  it('семья без ответа: «не ответил», без даты, с предупреждением о составе', async () => {
    open();

    const family = await card('Белые');
    expect(family.getByText('Анна').closest('li')).toHaveTextContent('не ответил');
    expect(family.getByText(/Отправлено$/)).toBeInTheDocument();
    expect(family.getByRole('status')).toHaveTextContent('состав семьи изменился');
  });

  it('дата ответа показывается в часовом поясе браузера по-русски', async () => {
    open();

    const family = await card('Орловы');
    expect(family.getByText(/ответ от 9 декабря 2026/)).toBeInTheDocument();
  });
});

describe('Ответы: фильтр', () => {
  const names = () =>
    screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);

  it.each([
    ['Все семьи', ['Белые', 'Орловы', 'Семёновы']],
    ['Ответили', ['Орловы', 'Семёновы']],
    ['Не ответили', ['Белые']],
    ['Придёт хотя бы один', ['Семёновы']],
    ['Никто не придёт', ['Орловы']],
  ])('«%s»', async (label, expected) => {
    const data = overview();
    data.households = [data.households[2]!, data.households[1]!, data.households[0]!];
    open({ data });
    await screen.findByRole('heading', { name: 'Семёновы' });

    fireEvent.change(screen.getByLabelText('Показать'), {
      target: {
        value: {
          'Все семьи': 'all',
          Ответили: 'responded',
          'Не ответили': 'pending',
          'Придёт хотя бы один': 'coming',
          'Никто не придёт': 'declined',
        }[label],
      },
    });

    expect(names()).toEqual(expected);
  });

  it('если никто не подходит, так и пишет', async () => {
    const data = overview();
    data.households = [data.households[2]!];
    open({ data });
    await screen.findByRole('heading', { name: 'Белые' });

    fireEvent.change(screen.getByLabelText('Показать'), { target: { value: 'declined' } });

    expect(screen.getByRole('status')).toHaveTextContent('Таких семей нет');
  });
});

describe('Ответы: ответ за гостей', () => {
  const PUT_H3 = `PUT ${API}/invitations/i-h3/rsvp`;
  const PUT_H1 = `PUT ${API}/invitations/i-h1/rsvp`;

  it('кнопки по праву «гости: правка»: без ответа — «Ответить за гостей», с ответом — «Изменить ответ»', async () => {
    open();

    expect(
      (await card('Белые')).getByRole('button', { name: 'Ответить за гостей: Белые' }),
    ).toBeInTheDocument();
    expect(
      (await card('Семёновы')).getByRole('button', { name: 'Изменить ответ: Семёновы' }),
    ).toBeInTheDocument();
  });

  it('только с просмотром гостей ответить нельзя, историю смотреть можно', async () => {
    const me = meAs('PLANNER');
    me.weddings[0]!.permissions = ['wedding.view', 'guests.view'];
    open({ me });

    const family = await card('Семёновы');
    expect(family.queryByRole('button', { name: /Изменить ответ/ })).not.toBeInTheDocument();
    expect(family.getByRole('button', { name: 'История: Семёновы' })).toBeInTheDocument();
    expect(
      (await card('Белые')).queryByRole('button', { name: /Ответить за гостей/ }),
    ).not.toBeInTheDocument();
  });

  it('без отметки о присутствии не сохраняет; обязательный вопрос можно пропустить', async () => {
    const api = open({ extra: { [PUT_H3]: json(overview().households[2]) } });
    fireEvent.click(
      (await card('Белые')).getByRole('button', { name: 'Ответить за гостей: Белые' }),
    );
    const dialog = within(await screen.findByRole('dialog', { name: 'Ответить за гостей' }));
    expect(dialog.getByText(/Обязательные вопросы можно оставить без ответа/)).toBeInTheDocument();

    fireEvent.click(dialog.getByRole('button', { name: 'Сохранить ответ' }));
    expect(dialog.getByRole('alert')).toHaveTextContent('Проверьте отмеченные поля');
    expect(dialog.getByRole('group', { name: 'Анна' })).toHaveAccessibleDescription(
      'Отметьте, придёт ли гость',
    );
    expect(api.requests.some(({ method }) => method === 'PUT')).toBe(false);

    fireEvent.click(dialog.getByRole('radio', { name: 'Придёт' }));
    // вопрос о госте появляется у пришедшего; обязательный, но из админки его можно пропустить
    expect(dialog.getByRole('combobox', { name: 'Что вы едите? — Анна' })).toBeInTheDocument();
    fireEvent.click(dialog.getByRole('button', { name: 'Сохранить ответ' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await api.sent(PUT_H3)).toEqual({
      guests: [{ guestId: 'g4', attendance: 'ACCEPTED', plusOne: false, plusOneName: null }],
      answers: [],
    });
    // ответы перечитываются после сохранения
    expect(api.requests.filter(({ url }) => url.endsWith('/responses')).length).toBeGreaterThan(1);
  });

  it('«Изменить ответ» начинает с сохранённого ответа, без выключенных вопросов; «+1» правится', async () => {
    const data = overview();
    data.households[0]!.guests[0]!.plusOneAllowed = true;
    const api = open({ data, extra: { [PUT_H1]: json(data.households[0]) } });
    fireEvent.click(
      (await card('Семёновы')).getByRole('button', { name: 'Изменить ответ: Семёновы' }),
    );
    const dialog = within(await screen.findByRole('dialog', { name: 'Изменить ответ' }));

    const alena = within(dialog.getByRole('group', { name: 'Алёна' }));
    expect(alena.getByRole('radio', { name: 'Придёт' })).toBeChecked();
    expect(alena.getByRole('checkbox', { name: 'Придёт с «+1»' })).toBeChecked();
    expect(alena.getByRole('textbox', { name: 'Имя спутника (необязательно)' })).toHaveValue(
      'Олег',
    );
    expect(dialog.getByRole('group', { name: 'Миша (ребёнок)' })).toBeInTheDocument();
    expect(dialog.getByRole('combobox', { name: 'Что вы едите? — Алёна' })).toHaveValue('fish');
    expect(dialog.getByRole('checkbox', { name: 'Рок' })).toBeChecked();
    expect(dialog.queryByText(/Нужен трансфер/)).not.toBeInTheDocument();

    fireEvent.change(alena.getByRole('textbox', { name: 'Имя спутника (необязательно)' }), {
      target: { value: 'Лев' },
    });
    fireEvent.click(dialog.getByRole('checkbox', { name: 'Поп' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Сохранить ответ' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await api.sent(PUT_H1)).toEqual({
      guests: [
        { guestId: 'g1', attendance: 'ACCEPTED', plusOne: true, plusOneName: 'Лев' },
        { guestId: 'g2', attendance: 'DECLINED', plusOne: false, plusOneName: null },
      ],
      answers: [
        { questionId: Q_DIET, guestId: 'g1', value: 'fish' },
        { questionId: Q_SONG, guestId: null, value: ['rock'] },
      ],
    });
  });

  it('после срока ответа — пометка, а сохранить всё равно можно', async () => {
    open({
      extra: {
        [WEDDING]: json({ ...bilingual, rsvpDeadline: '2026-01-10T20:00:00.000Z' }),
      },
    });
    fireEvent.click((await card('Орловы')).getByRole('button', { name: 'Изменить ответ: Орловы' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Изменить ответ' }));

    expect(dialog.getByText('Срок ответа прошёл, гости ответ уже не меняют.')).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Сохранить ответ' })).toBeEnabled();
  });

  it('окно держит семью на момент открытия: новый гость после перечитывания не ломает форму', async () => {
    const api = open({ extra: { [PUT_H1]: failure(400) } });
    fireEvent.click(
      (await card('Семёновы')).getByRole('button', { name: 'Изменить ответ: Семёновы' }),
    );
    const dialog = within(await screen.findByRole('dialog', { name: 'Изменить ответ' }));
    const grown = overview();
    grown.households[0]!.guests.push(guest('g9', 'Новый', null));
    api.handlers[RESPONSES] = json(grown);

    fireEvent.click(dialog.getByRole('button', { name: 'Сохранить ответ' }));

    expect(await dialog.findByRole('alert')).toHaveTextContent('Обновите страницу');
    await waitFor(() =>
      expect(api.requests.filter(({ url }) => url.endsWith('/responses')).length).toBeGreaterThan(
        1,
      ),
    );
    expect(dialog.queryByRole('group', { name: 'Новый' })).not.toBeInTheDocument();
    expect(dialog.getByRole('group', { name: 'Алёна' })).toBeInTheDocument();
  });

  it.each([
    [409, 'Ответ не сохранён: приглашение отозвано или изменилось. Обновите страницу'],
    [400, 'Ответ не принят: состав семьи или вопросы могли измениться. Обновите страницу'],
    [403, 'Недостаточно прав'],
  ])('ошибка API %i объясняется в окне', async (status, text) => {
    open({ extra: { [PUT_H1]: failure(status) } });
    fireEvent.click(
      (await card('Семёновы')).getByRole('button', { name: 'Изменить ответ: Семёновы' }),
    );
    const dialog = within(await screen.findByRole('dialog', { name: 'Изменить ответ' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Сохранить ответ' }));

    expect(await dialog.findByRole('alert')).toHaveTextContent(text);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('Ответы: история', () => {
  const HISTORY_H1 = `GET ${API}/invitations/i-h1/rsvp/history`;
  const snapshot = (attendance: 'ACCEPTED' | 'DECLINED', food: string) => ({
    submittedAt: '2026-12-09T10:00:00.000Z',
    guests: [
      { guestId: 'g1', attendance, plusOne: false, plusOneName: null },
      { guestId: 'g2', attendance: 'DECLINED', plusOne: false, plusOneName: null },
    ],
    answers: [{ questionId: Q_DIET, guestId: 'g1', value: food }],
  });

  const openHistory = async (history: unknown) => {
    open({ extra: { [HISTORY_H1]: json(history) } });
    fireEvent.click((await card('Семёновы')).getByRole('button', { name: 'История: Семёновы' }));
    return within(await screen.findByRole('dialog', { name: 'История ответа' }));
  };

  it('версии от новых к старым: кто, когда и что изменил', async () => {
    const dialog = await openHistory([
      {
        id: 'v3',
        createdAt: '2026-12-10T09:00:00.000Z',
        source: 'ADMIN',
        author: 'planner@example.test',
        snapshot: snapshot('DECLINED', 'fish'),
      },
      {
        id: 'v2',
        createdAt: '2026-12-09T12:00:00.000Z',
        source: 'GUEST',
        author: null,
        snapshot: snapshot('ACCEPTED', 'fish'),
      },
      {
        id: 'v1',
        createdAt: '2026-12-09T10:00:00.000Z',
        source: 'GUEST',
        author: null,
        snapshot: snapshot('ACCEPTED', 'meat'),
      },
    ]);

    const versions = within(await dialog.findByRole('list', { name: 'Версии ответа' }))
      .getAllByRole('listitem')
      .filter((item) => item.parentElement?.tagName === 'OL');
    expect(versions).toHaveLength(3);
    expect(versions[0]).toHaveTextContent('planner@example.test');
    expect(versions[0]).toHaveTextContent('10 декабря 2026');
    expect(versions[0]).toHaveTextContent('Алёна: придёт → не придёт');
    expect(versions[1]).toHaveTextContent('Гость по ссылке');
    expect(versions[1]).toHaveTextContent('Что вы едите? — Алёна: Мясо → Рыба');
    expect(versions[2]).toHaveTextContent('Первый ответ:');
    expect(versions[2]).toHaveTextContent('Миша: не придёт');
  });

  it('без версий — пустое состояние', async () => {
    const dialog = await openHistory([]);

    expect(await dialog.findByText('Правок пока нет')).toBeInTheDocument();
  });

  it('у семьи без ответа истории нет', async () => {
    open();

    expect(
      (await card('Белые')).queryByRole('button', { name: /История/ }),
    ).not.toBeInTheDocument();
  });
});
