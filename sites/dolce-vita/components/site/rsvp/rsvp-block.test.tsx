import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { GuestInvitation, SubmitRsvpRequest } from '@wedding/contracts';
import { TOKEN_STORAGE_KEY, type FetchLike } from '@wedding/site-kit';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RSVP_SAMPLE_IDS, RSVP_SAMPLE_STATES, rsvpSample } from '@/content/fixtures/rsvp';
import { RsvpBlock } from './rsvp-block';

// Блок «Вы будете с нами?» (план rsvp-site, ADR-01): ответ семьи по личной ссылке

const TOKEN = 'T'.repeat(43);
const MASHA = '11111111-1111-4111-8111-111111111111';
const IVAN = '22222222-2222-4222-8222-222222222222';
const Q_DIET = '33333333-3333-4333-8333-333333333333';
const Q_SONG = '44444444-4444-4444-8444-444444444444';
const Q_ALLERGY = '55555555-5555-4555-8555-555555555555';
const Q_FLAG = '66666666-6666-4666-8666-666666666666';

const invitation = (over: Partial<GuestInvitation> = {}): GuestInvitation => ({
  weddingName: 'Анна и Пётр',
  householdName: 'Семья Ивановых',
  guests: [
    { id: MASHA, firstName: 'Мария', lastName: 'Иванова', isChild: false, plusOneAllowed: true },
    { id: IVAN, firstName: 'Иван', lastName: null, isChild: true, plusOneAllowed: false },
  ],
  questions: [],
  languages: ['ru', 'en'],
  rsvpDeadline: null,
  closed: false,
  response: null,
  ...over,
});

const dietQuestion: GuestInvitation['questions'][number] = {
  id: Q_DIET,
  type: 'SINGLE_CHOICE',
  scope: 'GUEST',
  label: { ru: 'Что вы едите?', en: 'What do you eat?' },
  isRequired: true,
  options: [
    { value: 'meat', label: { ru: 'Мясо', en: 'Meat' } },
    { value: 'fish', label: { ru: 'Рыба' } },
  ],
};

const songQuestion: GuestInvitation['questions'][number] = {
  id: Q_SONG,
  type: 'TEXT',
  scope: 'HOUSEHOLD',
  label: { ru: 'Любимая песня', en: 'Favourite song' },
  isRequired: false,
  options: [],
};

interface Call {
  url: string;
  method: string;
  authorization: string | undefined;
  body: SubmitRsvpRequest | null;
}

type Reply = { status: number; body?: unknown } | 'network-error';

// Заглушка сайта свадьбы: ответы по очереди для загрузки и для отправки
function fakeSite({ load = [], submit = [] }: { load?: Reply[]; submit?: Reply[] }) {
  const calls: Call[] = [];
  const queues = { GET: [...load], PUT: [...submit] };

  const fetch: FetchLike = (url, init) => {
    const method = (init?.method ?? 'GET') as 'GET' | 'PUT';
    calls.push({
      url,
      method,
      authorization: init?.headers?.authorization,
      body: init?.body ? (JSON.parse(init.body) as SubmitRsvpRequest) : null,
    });
    const reply = queues[method].shift() ?? { status: 500 };
    if (reply === 'network-error') return Promise.reject(new TypeError('fetch failed'));
    return Promise.resolve({ status: reply.status, json: () => Promise.resolve(reply.body) });
  };

  return { fetch, calls, submitted: () => calls.filter((call) => call.method === 'PUT') };
}

const ok = (value: GuestInvitation): Reply => ({ status: 200, body: value });

function openLink(path = '/ru/invite', hash = `#${TOKEN}`) {
  window.history.replaceState(null, '', `${path}${hash}`);
}

const radio = (group: string, name: string) =>
  within(screen.getByRole('group', { name: new RegExp(`^${group}`) })).getByRole('radio', { name });

const GREETING = /мы ждём вас!$/;

beforeEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('без личной ссылки', () => {
  it('на главной без токена — текст про личную ссылку, формы нет, к серверу не ходит', async () => {
    const site = fakeSite({});
    render(<RsvpBlock locale="ru" fetch={site.fetch} />);

    expect(
      await screen.findByText('Ответить можно по личной ссылке из приглашения.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Подтвердить/ })).toBeNull();
    expect(site.calls).toHaveLength(0);
  });

  it('якорь раздела в адресе — не токен: адрес не трогается', async () => {
    const site = fakeSite({});
    window.history.replaceState(null, '', '/ru#rsvp');
    render(<RsvpBlock locale="ru" fetch={site.fetch} />);

    await screen.findByText(/по личной ссылке/);
    expect(window.location.hash).toBe('#rsvp');
    expect(site.calls).toHaveLength(0);
  });

  it('на всех языках сайта', async () => {
    for (const [locale, text] of [
      ['en', 'You can reply using the personal link from your invitation.'],
      ['hy', 'Պատասխանել կարող եք հրավերի անձնական հղումով։'],
    ] as const) {
      const { unmount } = render(<RsvpBlock locale={locale} fetch={fakeSite({}).fetch} />);
      expect(await screen.findByText(text)).toBeInTheDocument();
      unmount();
    }
  });
});

describe('по личной ссылке', () => {
  it('показывает загрузку, потом семью поимённо; токен — в заголовке, из адреса убран', async () => {
    const site = fakeSite({ load: [ok(invitation())] });
    openLink();
    render(<RsvpBlock locale="ru" fetch={site.fetch} />);

    expect(await screen.findByRole('status')).toHaveTextContent('Загружаем приглашение');
    expect(await screen.findByText('Семья Ивановых, мы ждём вас!')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /^Мария Иванова/ })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /^Иван.*ребёнок/ })).toBeInTheDocument();
    expect(site.calls[0]).toMatchObject({
      url: '/api/guest/invitation',
      authorization: `Bearer ${TOKEN}`,
    });
    expect(window.location.hash).toBe('');
    expect(window.location.pathname).toBe('/ru/invite');
  });

  it('на / токен этой вкладки берётся из sessionStorage — форма семьи', async () => {
    window.sessionStorage.setItem(TOKEN_STORAGE_KEY, TOKEN);
    const site = fakeSite({ load: [ok(invitation())] });
    render(<RsvpBlock locale="ru" fetch={site.fetch} />);

    expect(await screen.findByText(GREETING)).toBeInTheDocument();
  });

  it('по личной ссылке блок прокручивается к себе, когда готов', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const site = fakeSite({ load: [ok(invitation())] });
    openLink();
    render(
      <section>
        <RsvpBlock locale="ru" focus fetch={site.fetch} />
      </section>,
    );

    await screen.findByText(GREETING);
    await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
  });

  it('сервер ответил «не найдено» — «ссылка не работает» без повтора, токен забыт', async () => {
    const site = fakeSite({ load: [{ status: 404 }] });
    openLink();
    render(<RsvpBlock locale="ru" fetch={site.fetch} />);

    const heading = await screen.findByRole('heading', { name: 'Ссылка не работает' });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(screen.queryByRole('button', { name: 'Повторить' })).toBeNull();
    expect(window.sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });

  it.each([
    [{ status: 429 }, 'Слишком много попыток'],
    [{ status: 500 }, 'Что-то пошло не так'],
    ['network-error' as const, 'Нет связи с сервером'],
  ])('сбой загрузки %j — сообщение и повтор', async (reply, title) => {
    const site = fakeSite({ load: [reply, ok(invitation())] });
    openLink();
    render(<RsvpBlock locale="ru" fetch={site.fetch} />);

    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByText(GREETING)).toBeInTheDocument();
  });
});

describe('ответ на приглашение', () => {
  async function opened(value = invitation(), submit: Reply[] = []) {
    const site = fakeSite({ load: [ok(value)], submit });
    openLink();
    render(<RsvpBlock locale="ru" fetch={site.fetch} />);
    await screen.findByText(GREETING);
    return site;
  }

  it('без выбора «С радостью! / Не получится» не отправляет и объявляет ошибку у гостя', async () => {
    const site = await opened();

    fireEvent.click(screen.getByRole('button', { name: /Подтвердить присутствие/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Проверьте ответ');
    const group = screen.getByRole('group', { name: /^Мария Иванова/ });
    expect(group).toHaveAccessibleDescription('Выберите, сможет ли прийти.');
    fireEvent.click(radio('Мария Иванова', 'С радостью!'));
    expect(group).not.toHaveAccessibleDescription();
    expect(site.submitted()).toHaveLength(0);
  });

  it('отправляет ответ с «+1» и показывает «ответ сохранён»', async () => {
    const saved = invitation({
      response: {
        submittedAt: '2026-12-09T10:00:00.000Z',
        guests: [
          { guestId: MASHA, attendance: 'ACCEPTED', plusOne: true, plusOneName: 'Олег' },
          { guestId: IVAN, attendance: 'DECLINED', plusOne: false, plusOneName: null },
        ],
        answers: [],
      },
    });
    const site = await opened(invitation(), [ok(saved)]);

    fireEvent.click(radio('Мария Иванова', 'С радостью!'));
    fireEvent.click(radio('Иван', 'Не получится'));
    // «+1» есть только у того, кому он разрешён, и только у пришедшего
    expect(within(screen.getByRole('group', { name: /^Иван/ })).queryByRole('checkbox')).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Приду со спутником (+1)' }));
    fireEvent.change(screen.getByLabelText(/Имя спутника/), { target: { value: ' Олег ' } });
    fireEvent.click(screen.getByRole('button', { name: /Подтвердить присутствие/ }));

    const heading = await screen.findByRole('heading', { name: 'Спасибо, ответ сохранён' });
    // фокус ставит эффект уже после появления заголовка
    await waitFor(() => expect(heading).toHaveFocus());
    expect(site.submitted()[0]).toMatchObject({
      url: '/api/guest/rsvp',
      authorization: `Bearer ${TOKEN}`,
      body: {
        guests: [
          { guestId: MASHA, attendance: 'ACCEPTED', plusOne: true, plusOneName: 'Олег' },
          { guestId: IVAN, attendance: 'DECLINED', plusOne: false, plusOneName: null },
        ],
        answers: [],
      },
    });
    const item = screen.getByText('Мария Иванова').closest('li');
    expect(item).toHaveTextContent('С радостью!');
    expect(item).toHaveTextContent('Со спутником: Олег');
  });

  it('вопрос с одним вариантом — выпадающий список с подсказкой вариантов, только пришедшим', async () => {
    const site = await opened(invitation({ questions: [dietQuestion, songQuestion] }), [
      ok(invitation()),
    ]);
    fireEvent.click(radio('Мария Иванова', 'С радостью!'));
    fireEvent.click(radio('Иван', 'Не получится'));

    const select = screen.getByRole('combobox', { name: /Что вы едите\?/ });
    expect(select).toHaveAccessibleDescription('Мясо · Рыба');
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
    fireEvent.change(select, { target: { value: 'fish' } });
    fireEvent.click(screen.getByRole('button', { name: /Подтвердить присутствие/ }));

    await waitFor(() => expect(site.submitted()).toHaveLength(1));
    expect(site.submitted()[0]?.body?.answers).toEqual([
      { questionId: Q_DIET, guestId: MASHA, value: 'fish' },
    ]);
  });

  it('все типы вопросов попадают в ответ в нужном виде', async () => {
    const questions: GuestInvitation['questions'] = [
      {
        id: Q_ALLERGY,
        type: 'MULTIPLE_CHOICE',
        scope: 'HOUSEHOLD',
        label: { ru: 'Аллергии' },
        isRequired: false,
        options: [
          { value: 'nuts', label: { ru: 'Орехи' } },
          { value: 'milk', label: { ru: 'Молоко' } },
        ],
      },
      {
        id: Q_FLAG,
        type: 'BOOLEAN',
        scope: 'HOUSEHOLD',
        label: { ru: 'Нужен трансфер?' },
        isRequired: true,
        options: [],
      },
      { ...songQuestion, type: 'TEXTAREA' },
    ];
    const site = await opened(invitation({ questions }), [ok(invitation())]);
    fireEvent.click(radio('Мария Иванова', 'Не получится'));
    fireEvent.click(radio('Иван', 'Не получится'));

    fireEvent.click(screen.getByRole('checkbox', { name: 'Орехи' }));
    fireEvent.click(radio('Нужен трансфер', 'Нет'));
    fireEvent.change(screen.getByRole('textbox', { name: /Любимая песня/ }), {
      target: { value: 'Тарантелла' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Подтвердить присутствие/ }));

    await waitFor(() => expect(site.submitted()).toHaveLength(1));
    expect(site.submitted()[0]?.body?.answers).toEqual([
      { questionId: Q_ALLERGY, guestId: null, value: ['nuts'] },
      { questionId: Q_FLAG, guestId: null, value: false },
      { questionId: Q_SONG, guestId: null, value: 'Тарантелла' },
    ]);
  });

  it.each([
    [{ status: 409 }, 'Приглашение изменилось'],
    [{ status: 400 }, 'Ответ не принят'],
    [{ status: 404 }, 'Ссылка перестала действовать'],
    [{ status: 429 }, 'Слишком много попыток'],
    [{ status: 500 }, 'Ответ не отправлен — попробуйте чуть позже'],
    ['network-error' as const, 'Нет связи с сервером'],
  ])('сбой отправки %j: сообщение, введённое не теряется', async (reply, text) => {
    await opened(invitation(), [reply]);
    fireEvent.click(radio('Мария Иванова', 'Не получится'));
    fireEvent.click(radio('Иван', 'Не получится'));

    fireEvent.click(screen.getByRole('button', { name: /Подтвердить присутствие/ }));

    const alert = await screen.findByRole('alert');
    await waitFor(() => expect(alert).toHaveTextContent(text));
    await waitFor(() => expect(alert).toHaveFocus());
    expect(radio('Мария Иванова', 'Не получится')).toBeChecked();
  });

  it('при конфликте предлагает обновить и загружает приглашение заново', async () => {
    const site = fakeSite({
      load: [ok(invitation()), ok(invitation({ householdName: 'Семья Петровых' }))],
      submit: [{ status: 409 }],
    });
    openLink();
    render(<RsvpBlock locale="ru" fetch={site.fetch} />);
    await screen.findByText(GREETING);
    fireEvent.click(radio('Мария Иванова', 'Не получится'));
    fireEvent.click(radio('Иван', 'Не получится'));
    fireEvent.click(screen.getByRole('button', { name: /Подтвердить присутствие/ }));

    fireEvent.click(await screen.findByRole('button', { name: 'Обновить' }));

    expect(await screen.findByText('Семья Петровых, мы ждём вас!')).toBeInTheDocument();
  });

  it('кнопка заблокирована, пока ответ отправляется', async () => {
    let release: (value: { status: number; json: () => Promise<unknown> }) => void = () => {};
    const site = fakeSite({ load: [ok(invitation())] });
    const fetch: FetchLike = (url, init) =>
      init?.method === 'PUT'
        ? new Promise((resolve) => {
            release = resolve;
          })
        : site.fetch(url, init);
    openLink();
    render(<RsvpBlock locale="ru" fetch={fetch} />);
    await screen.findByText(GREETING);
    fireEvent.click(radio('Мария Иванова', 'Не получится'));
    fireEvent.click(radio('Иван', 'Не получится'));

    fireEvent.click(screen.getByRole('button', { name: /Подтвердить присутствие/ }));

    expect(await screen.findByRole('button', { name: 'Отправляем…' })).toBeDisabled();
    release({ status: 200, json: () => Promise.resolve(invitation()) });
  });
});

describe('сохранённый ответ', () => {
  const response: NonNullable<GuestInvitation['response']> = {
    submittedAt: '2026-12-09T10:00:00.000Z',
    guests: [
      { guestId: MASHA, attendance: 'ACCEPTED', plusOne: false, plusOneName: null },
      { guestId: IVAN, attendance: 'DECLINED', plusOne: false, plusOneName: null },
    ],
    answers: [
      { questionId: Q_SONG, guestId: null, value: 'Ария' },
      { questionId: Q_DIET, guestId: MASHA, value: 'meat' },
    ],
  };

  it('показывает ответ с ответами на вопросы и правится: форма заполнена прежним ответом', async () => {
    const value = invitation({ questions: [dietQuestion, songQuestion], response });
    const site = fakeSite({ load: [ok(value)], submit: [ok(value)] });
    openLink();
    render(<RsvpBlock locale="ru" fetch={site.fetch} />);

    expect(
      await screen.findByRole('heading', { name: 'Спасибо, ответ сохранён' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Мария Иванова').closest('li')).toHaveTextContent(
      'Что вы едите?: Мясо',
    );
    expect(screen.getByText('Любимая песня').closest('li')).toHaveTextContent('Ария');

    fireEvent.click(screen.getByRole('button', { name: 'Изменить ответ' }));

    expect(radio('Мария Иванова', 'С радостью!')).toBeChecked();
    expect(radio('Иван', 'Не получится')).toBeChecked();
    expect(screen.getByRole('textbox', { name: /Любимая песня/ })).toHaveValue('Ария');

    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(screen.getByRole('heading', { name: 'Спасибо, ответ сохранён' })).toBeInTheDocument();
    expect(site.submitted()).toHaveLength(0);
  });

  it('срок ответа прошёл: ответ виден, править нельзя', async () => {
    const site = fakeSite({ load: [ok(invitation({ closed: true, response }))] });
    openLink();
    render(<RsvpBlock locale="ru" fetch={site.fetch} />);

    expect(
      await screen.findByRole('heading', { name: 'Спасибо, ответ сохранён' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent('Срок ответа прошёл');
    expect(screen.queryByRole('button', { name: 'Изменить ответ' })).toBeNull();
  });

  it('срок ответа прошёл, а ответа нет: формы нет', async () => {
    const site = fakeSite({ load: [ok(invitation({ closed: true }))] });
    openLink();
    render(<RsvpBlock locale="ru" fetch={site.fetch} />);

    expect(await screen.findByRole('note')).toHaveTextContent('Срок ответа прошёл');
    expect(screen.queryByRole('button', { name: /Подтвердить/ })).toBeNull();
  });

  it('до срока показывает, до какого числа ответить', async () => {
    const site = fakeSite({
      load: [ok(invitation({ rsvpDeadline: '2027-03-01T12:00:00.000Z' }))],
    });
    openLink();
    render(<RsvpBlock locale="ru" fetch={site.fetch} />);

    expect(await screen.findByText(/Пожалуйста, ответьте до .*2027/)).toBeInTheDocument();
  });
});

describe('языки', () => {
  it('подписи — на языке страницы, вопрос без перевода — на основном языке свадьбы', async () => {
    const site = fakeSite({ load: [ok(invitation({ questions: [dietQuestion] }))] });
    openLink('/en/invite');
    render(<RsvpBlock locale="en" fetch={site.fetch} />);
    await screen.findByText('Семья Ивановых, we look forward to seeing you!');

    fireEvent.click(radio('Мария Иванова', 'With pleasure!'));
    fireEvent.click(radio('Иван', 'Sadly, no'));

    const select = screen.getByRole('combobox', { name: /What do you eat\?/ });
    expect(within(select).getByRole('option', { name: 'Рыба' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Confirm attendance/ })).toBeInTheDocument();
  });

  it('армянский', async () => {
    const site = fakeSite({ load: [ok(invitation())] });
    openLink('/hy/invite');
    render(<RsvpBlock locale="hy" fetch={site.fetch} />);

    expect(await screen.findByText('Семья Ивановых, սպասում ենք ձեզ։')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Հաստատել ներկայությունը/ })).toBeInTheDocument();
  });
});

describe('образец для портфолио', () => {
  it('вымышленная семья без обращения к серверу; ответ сохраняется до перезагрузки', async () => {
    const site = fakeSite({});
    window.history.replaceState(null, '', `/ru#${TOKEN}`);
    render(<RsvpBlock locale="ru" sample={rsvpSample('ru')} fetch={site.fetch} />);

    expect(await screen.findByText('Семья Беловых, мы ждём вас!')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /^Соня.*ребёнок/ })).toBeInTheDocument();
    fireEvent.click(radio('Ольга Белова', 'С радостью!'));
    fireEvent.click(radio('Артём Белов', 'С радостью!'));
    fireEvent.click(radio('Соня', 'Не получится'));
    // в семье «+1» не бывает
    expect(screen.queryByRole('checkbox', { name: 'Приду со спутником (+1)' })).toBeNull();
    for (const select of screen.getAllByRole('combobox')) {
      fireEvent.change(select, { target: { value: 'vegetarian' } });
    }
    fireEvent.click(screen.getByRole('button', { name: /Подтвердить присутствие/ }));

    expect(
      await screen.findByRole('heading', { name: 'Спасибо, ответ сохранён' }),
    ).toBeInTheDocument();
    expect(site.calls).toHaveLength(0);
    // фрагмент образца не трогается: токен ему не нужен
    expect(window.location.hash).toBe(`#${TOKEN}`);
  });

  it('состояния образца для проверки вёрстки', async () => {
    const { rerender } = render(<RsvpBlock locale="ru" sample={rsvpSample('ru', 'no-link')} />);
    expect(await screen.findByText(/по личной ссылке/)).toBeInTheDocument();

    rerender(<RsvpBlock key="closed" locale="ru" sample={rsvpSample('ru', 'closed')} />);
    expect(await screen.findByRole('note')).toHaveTextContent('Срок ответа прошёл');
    expect(screen.getByText('Ольга Белова').closest('li')).toHaveTextContent('Веганское');

    rerender(<RsvpBlock key="invalid" locale="ru" sample={rsvpSample('ru', 'invalid-link')} />);
    expect(await screen.findByRole('heading', { name: 'Ссылка не работает' })).toBeInTheDocument();
  });

  it('«+1» — у одиночного гостя, семья из одного человека', async () => {
    render(<RsvpBlock locale="ru" sample={rsvpSample('ru', 'solo')} />);
    expect(await screen.findByText('Михаил Орлов, мы ждём вас!')).toBeInTheDocument();
    fireEvent.click(radio('Михаил Орлов', 'С радостью!'));
    expect(screen.getByRole('checkbox', { name: 'Приду со спутником (+1)' })).toBeInTheDocument();
    // гость один — подписи «Для: …» у вопроса нет
    expect(screen.getByRole('combobox')).toBeInTheDocument();
    expect(screen.queryByText(/^Для:/)).toBeNull();
  });

  it('до запуска JavaScript образец не рисуется: даты — в часовом поясе гостя', () => {
    const html = renderToString(<RsvpBlock locale="ru" sample={rsvpSample('ru', 'saved')} />);
    expect(html).not.toContain('Семья Беловых');
    expect(html).toContain('<noscript>');
  });

  it('у образца два вопроса макета: питание и аллергии', () => {
    const { invitation: sample } = rsvpSample('en');
    expect(sample.questions.map(({ id }) => id)).toEqual([
      RSVP_SAMPLE_IDS.diet,
      RSVP_SAMPLE_IDS.allergies,
    ]);
    expect(sample.guests.filter(({ isChild }) => isChild)).toHaveLength(1);
  });

  it('«+1» в образцах — только у гостя, который в семье один', () => {
    for (const state of RSVP_SAMPLE_STATES) {
      const { guests } = rsvpSample('ru', state).invitation;
      if (guests.length > 1)
        expect(guests.some(({ plusOneAllowed }) => plusOneAllowed)).toBe(false);
    }
    expect(rsvpSample('ru', 'solo').invitation.guests).toMatchObject([{ plusOneAllowed: true }]);
  });
});

describe('без JavaScript', () => {
  it('в разметке — текст вместо формы', () => {
    const { container } = render(<RsvpBlock locale="ru" fetch={fakeSite({}).fetch} />);
    expect(container.querySelector('noscript')).not.toBeNull();
  });
});
