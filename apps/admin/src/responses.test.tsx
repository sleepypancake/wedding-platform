import { fireEvent, screen, within } from '@testing-library/react';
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
