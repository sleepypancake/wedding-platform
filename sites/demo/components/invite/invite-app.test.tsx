import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { GuestInvitation, SubmitRsvpRequest } from '@wedding/contracts';
import type { FetchLike } from '@wedding/site-kit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InviteApp } from './invite-app';

const TOKEN = 'T'.repeat(43);
const MASHA = '11111111-1111-4111-8111-111111111111';
const IVAN = '22222222-2222-4222-8222-222222222222';
const Q_DIET = '33333333-3333-4333-8333-333333333333';
const Q_SONG = '44444444-4444-4444-8444-444444444444';
const Q_COUNT = '55555555-5555-4555-8555-555555555555';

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
    { value: 'fish', label: { ru: 'Рыба', en: 'Fish' } },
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
function fakeSite({ load, submit = [] }: { load: Reply[]; submit?: Reply[] }) {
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

function setBrowserLanguages(languages: string[]) {
  vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(languages);
}

const radio = (group: string, name: string) =>
  within(screen.getByRole('group', { name: new RegExp(`^${group}`) })).getByRole('radio', { name });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('загрузка приглашения', () => {
  it('показывает загрузку, потом приветствие семьи и список гостей', async () => {
    const site = fakeSite({ load: [ok(invitation())] });
    openLink();

    render(<InviteApp routeLocale="ru" fetch={site.fetch} />);

    expect(screen.getByRole('status')).toHaveTextContent('Загружаем приглашение');
    expect(await screen.findByText('Здравствуйте, Семья Ивановых!')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.getByText(/Приглашаем вас на свадьбу: Анна и Пётр/)).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /Мария Иванова/ })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /Иван \(ребёнок\)/ })).toBeInTheDocument();
  });

  it('передаёт токен в заголовке и убирает его из адреса', async () => {
    const site = fakeSite({ load: [ok(invitation())] });
    openLink();

    render(<InviteApp routeLocale="ru" fetch={site.fetch} />);
    await screen.findByText(/^(Здравствуйте|Hello),/);

    expect(site.calls[0]).toMatchObject({
      url: '/api/guest/invitation',
      method: 'GET',
      authorization: `Bearer ${TOKEN}`,
    });
    expect(window.location.hash).toBe('');
    expect(window.location.href).not.toContain(TOKEN);
    expect(window.sessionStorage.length).toBe(1);
  });

  it('после перезагрузки берёт токен из sessionStorage', async () => {
    const site = fakeSite({ load: [ok(invitation()), ok(invitation())] });
    openLink();
    const first = render(<InviteApp routeLocale="ru" fetch={site.fetch} />);
    await screen.findByText(/^(Здравствуйте|Hello),/);
    first.unmount();

    render(<InviteApp routeLocale="ru" fetch={site.fetch} />);
    await screen.findByText(/^(Здравствуйте|Hello),/);

    expect(site.calls[1]?.authorization).toBe(`Bearer ${TOKEN}`);
  });

  it('без токена показывает «ссылка не работает» и не обращается к серверу', async () => {
    const site = fakeSite({ load: [] });

    render(<InviteApp routeLocale="ru" fetch={site.fetch} />);

    expect(await screen.findByRole('heading', { name: 'Ссылка не работает' })).toBeInTheDocument();
    expect(site.calls).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Повторить' })).not.toBeInTheDocument();
  });

  it('чужой фрагмент вместо токена — тоже «ссылка не работает»', async () => {
    const site = fakeSite({ load: [] });
    openLink('/ru/invite', '#section-2');

    render(<InviteApp routeLocale="ru" fetch={site.fetch} />);

    expect(await screen.findByRole('heading', { name: 'Ссылка не работает' })).toBeInTheDocument();
  });

  it('сервер ответил «не найдено» — «ссылка не работает» без повтора', async () => {
    const site = fakeSite({ load: [{ status: 404 }] });
    openLink();

    render(<InviteApp routeLocale="ru" fetch={site.fetch} />);

    expect(await screen.findByRole('heading', { name: 'Ссылка не работает' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Повторить' })).not.toBeInTheDocument();
    // мёртвый токен не остаётся во вкладке и не гоняется в API при следующем заходе
    expect(window.sessionStorage.length).toBe(0);
  });

  it.each([
    ['network-error' as const, 'Нет связи с сервером'],
    [{ status: 500 }, 'Что-то пошло не так'],
    [{ status: 429 }, 'Слишком много попыток'],
  ])('сбой %j: сообщение и повтор, который доводит до приглашения', async (reply, title) => {
    const site = fakeSite({ load: [reply, ok(invitation())] });
    openLink();

    render(<InviteApp routeLocale="ru" fetch={site.fetch} />);
    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByText('Здравствуйте, Семья Ивановых!')).toBeInTheDocument();
    expect(site.calls).toHaveLength(2);
  });
});

describe('ответ на приглашение', () => {
  it('не отправляет форму без выбора «придёт / не придёт» и объявляет ошибку', async () => {
    const site = fakeSite({ load: [ok(invitation())] });
    openLink();
    render(<InviteApp routeLocale="ru" fetch={site.fetch} />);
    await screen.findByText(/^(Здравствуйте|Hello),/);

    fireEvent.click(screen.getByRole('button', { name: 'Отправить ответ' }));

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Проверьте ответ');
    expect(alert).toHaveFocus();
    expect(screen.getAllByText('Выберите, придёт ли гость.')).toHaveLength(2);
    expect(site.submitted()).toHaveLength(0);
  });

  it('ошибка у гостя связана с его группой и исчезает после выбора', async () => {
    const site = fakeSite({ load: [ok(invitation())] });
    openLink();
    render(<InviteApp routeLocale="ru" fetch={site.fetch} />);
    await screen.findByText(/^(Здравствуйте|Hello),/);
    fireEvent.click(screen.getByRole('button', { name: 'Отправить ответ' }));

    expect(screen.getByRole('group', { name: /Мария Иванова/ })).toHaveAccessibleDescription(
      'Выберите, придёт ли гость.',
    );

    fireEvent.click(radio('Мария Иванова', 'Придёт'));
    fireEvent.click(radio('Иван', 'Не сможет прийти'));

    expect(screen.queryByText('Выберите, придёт ли гость.')).not.toBeInTheDocument();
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
    const site = fakeSite({ load: [ok(invitation())], submit: [ok(saved)] });
    openLink();
    render(<InviteApp routeLocale="ru" fetch={site.fetch} />);
    await screen.findByText(/^(Здравствуйте|Hello),/);

    fireEvent.click(radio('Мария Иванова', 'Придёт'));
    fireEvent.click(radio('Иван', 'Не сможет прийти'));
    // «+1» есть только у того, кому он разрешён, и только у пришедшего
    expect(within(screen.getByRole('group', { name: /^Иван/ })).queryByRole('checkbox')).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Придёт с парой (+1)' }));
    fireEvent.change(screen.getByLabelText('Имя спутника (необязательно)'), {
      target: { value: ' Олег ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить ответ' }));

    const heading = await screen.findByRole('heading', { name: 'Ответ сохранён' });
    expect(heading).toHaveFocus();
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
    expect(screen.getByText(/Мария Иванова/).closest('li')).toHaveTextContent(
      'Придёт, с парой: Олег',
    );
    expect(screen.queryByRole('button', { name: 'Отправить ответ' })).not.toBeInTheDocument();
  });

  it('при выборе «не придёт» «+1» сбрасывается', async () => {
    const site = fakeSite({ load: [ok(invitation())] });
    openLink();
    render(<InviteApp routeLocale="ru" fetch={site.fetch} />);
    await screen.findByText(/^(Здравствуйте|Hello),/);

    fireEvent.click(radio('Мария Иванова', 'Придёт'));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Придёт с парой (+1)' }));
    fireEvent.click(radio('Мария Иванова', 'Не сможет прийти'));

    expect(screen.queryByRole('checkbox', { name: 'Придёт с парой (+1)' })).not.toBeInTheDocument();
  });

  it('вопросы: обязательный о госте задаётся только пришедшим, необязательный можно пропустить', async () => {
    const site = fakeSite({
      load: [ok(invitation({ questions: [dietQuestion, songQuestion] }))],
      submit: [ok(invitation())],
    });
    openLink();
    render(<InviteApp routeLocale="ru" fetch={site.fetch} />);
    await screen.findByText(/^(Здравствуйте|Hello),/);

    // пока никто не придёт, вопрос о госте не показывается
    expect(screen.queryByText(/Что вы едите/)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Любимая песня/)).toBeInTheDocument();

    fireEvent.click(radio('Мария Иванова', 'Придёт'));
    fireEvent.click(radio('Иван', 'Не сможет прийти'));
    expect(screen.getAllByText(/Что вы едите/)).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Отправить ответ' }));
    expect(screen.getByText('Ответьте на этот вопрос.')).toBeInTheDocument();
    expect(site.submitted()).toHaveLength(0);

    fireEvent.click(screen.getByRole('radio', { name: 'Рыба' }));
    fireEvent.click(screen.getByRole('button', { name: 'Отправить ответ' }));

    await waitFor(() => expect(site.submitted()).toHaveLength(1));
    expect(site.submitted()[0]?.body?.answers).toEqual([
      { questionId: Q_DIET, guestId: MASHA, value: 'fish' },
    ]);
  });

  it('все типы вопросов попадают в ответ в нужном виде', async () => {
    const questions: GuestInvitation['questions'] = [
      { ...songQuestion, type: 'TEXTAREA', label: { ru: 'Пожелания' }, isRequired: true },
      {
        id: Q_COUNT,
        type: 'NUMBER',
        scope: 'HOUSEHOLD',
        label: { ru: 'Сколько мест' },
        isRequired: true,
        options: [],
      },
      {
        id: '66666666-6666-4666-8666-666666666666',
        type: 'BOOLEAN',
        scope: 'HOUSEHOLD',
        label: { ru: 'Нужен трансфер' },
        isRequired: true,
        options: [],
      },
      {
        id: '77777777-7777-4777-8777-777777777777',
        type: 'MULTIPLE_CHOICE',
        scope: 'HOUSEHOLD',
        label: { ru: 'Напитки' },
        isRequired: true,
        options: [
          { value: 'wine', label: { ru: 'Вино' } },
          { value: 'juice', label: { ru: 'Сок' } },
          { value: 'tea', label: { ru: 'Чай' } },
        ],
      },
    ];
    const site = fakeSite({ load: [ok(invitation({ questions }))], submit: [ok(invitation())] });
    openLink();
    render(<InviteApp routeLocale="ru" fetch={site.fetch} />);
    await screen.findByText(/^(Здравствуйте|Hello),/);

    fireEvent.click(radio('Мария Иванова', 'Не сможет прийти'));
    fireEvent.click(radio('Иван', 'Не сможет прийти'));
    fireEvent.change(screen.getByLabelText('Пожелания'), { target: { value: ' Тишины ' } });
    fireEvent.change(screen.getByLabelText('Сколько мест'), { target: { value: 'abc' } });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить ответ' }));
    expect(screen.getAllByText('Проверьте ответ.')).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('Сколько мест'), { target: { value: '2,5' } });
    fireEvent.click(
      within(screen.getByRole('group', { name: /Нужен трансфер/ })).getByRole('radio', {
        name: 'Нет',
      }),
    );
    const drinks = within(screen.getByRole('group', { name: /Напитки/ }));
    fireEvent.click(drinks.getByRole('checkbox', { name: 'Вино' }));
    fireEvent.click(drinks.getByRole('checkbox', { name: 'Чай' }));
    fireEvent.click(drinks.getByRole('checkbox', { name: 'Вино' }));
    fireEvent.click(screen.getByRole('button', { name: 'Отправить ответ' }));

    await waitFor(() => expect(site.submitted()).toHaveLength(1));
    const answers = site.submitted()[0]?.body?.answers ?? [];
    expect(answers).toHaveLength(4);
    expect(answers).toEqual(
      expect.arrayContaining([
        { questionId: Q_SONG, guestId: null, value: 'Тишины' },
        { questionId: Q_COUNT, guestId: null, value: 2.5 },
        expect.objectContaining({ value: false }),
        expect.objectContaining({ value: ['tea'] }),
      ]),
    );
  });

  it('кнопка заблокирована, пока ответ отправляется, повторный клик ничего не шлёт', async () => {
    let finish: (reply: { status: number; json(): Promise<unknown> }) => void = () => {};
    const pending = new Promise<{ status: number; json(): Promise<unknown> }>((resolve) => {
      finish = resolve;
    });
    const site = fakeSite({ load: [ok(invitation())] });
    const fetch: FetchLike = (url, init) =>
      init?.method === 'PUT' ? pending : site.fetch(url, init);
    openLink();
    render(<InviteApp routeLocale="ru" fetch={fetch} />);
    await screen.findByText(/^(Здравствуйте|Hello),/);
    fireEvent.click(radio('Мария Иванова', 'Не сможет прийти'));
    fireEvent.click(radio('Иван', 'Не сможет прийти'));

    fireEvent.click(screen.getByRole('button', { name: 'Отправить ответ' }));

    const busy = await screen.findByRole('button', { name: 'Отправляем…' });
    expect(busy).toBeDisabled();
    finish({ status: 200, json: () => Promise.resolve(invitation({ closed: false })) });
  });

  it.each([
    [{ status: 409 }, 'Состав приглашения изменился'],
    [{ status: 400 }, 'Ответ не принят'],
    [{ status: 404 }, 'Ссылка перестала действовать'],
    [{ status: 429 }, 'Слишком много попыток'],
    [{ status: 500 }, 'Ответ не отправлен — попробуйте чуть позже'],
    ['network-error' as const, 'Нет связи с сервером'],
  ])('сбой отправки %j: сообщение, введённое не теряется', async (reply, text) => {
    const site = fakeSite({ load: [ok(invitation())], submit: [reply] });
    openLink();
    render(<InviteApp routeLocale="ru" fetch={site.fetch} />);
    await screen.findByText(/^(Здравствуйте|Hello),/);
    fireEvent.click(radio('Мария Иванова', 'Не сможет прийти'));
    fireEvent.click(radio('Иван', 'Не сможет прийти'));

    fireEvent.click(screen.getByRole('button', { name: 'Отправить ответ' }));

    const alert = await screen.findByRole('alert');
    await waitFor(() => expect(alert).toHaveTextContent(text));
    expect(alert).toHaveFocus();
    expect(radio('Мария Иванова', 'Не сможет прийти')).toBeChecked();
    expect(screen.getByRole('button', { name: 'Отправить ответ' })).toBeEnabled();
  });

  it('при конфликте предлагает обновить страницу и загружает приглашение заново', async () => {
    const site = fakeSite({
      load: [ok(invitation()), ok(invitation({ householdName: 'Семья Петровых' }))],
      submit: [{ status: 409 }],
    });
    openLink();
    render(<InviteApp routeLocale="ru" fetch={site.fetch} />);
    await screen.findByText(/^(Здравствуйте|Hello),/);
    fireEvent.click(radio('Мария Иванова', 'Не сможет прийти'));
    fireEvent.click(radio('Иван', 'Не сможет прийти'));
    fireEvent.click(screen.getByRole('button', { name: 'Отправить ответ' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Обновить страницу' }));

    expect(await screen.findByText('Здравствуйте, Семья Петровых!')).toBeInTheDocument();
  });
});

describe('сохранённый ответ', () => {
  const response: NonNullable<GuestInvitation['response']> = {
    submittedAt: '2026-12-09T10:00:00.000Z',
    guests: [
      { guestId: MASHA, attendance: 'ACCEPTED', plusOne: false, plusOneName: null },
      { guestId: IVAN, attendance: 'DECLINED', plusOne: false, plusOneName: null },
    ],
    answers: [{ questionId: Q_SONG, guestId: null, value: 'Ария' }],
  };

  it('открывается как «ответ сохранён» и правится: форма заполнена прежним ответом', async () => {
    const site = fakeSite({
      load: [ok(invitation({ questions: [songQuestion], response }))],
      submit: [ok(invitation({ questions: [songQuestion], response }))],
    });
    openLink();
    render(<InviteApp routeLocale="ru" fetch={site.fetch} />);

    expect(await screen.findByRole('heading', { name: 'Ответ сохранён' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Отправить ответ' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Изменить ответ' }));

    expect(radio('Мария Иванова', 'Придёт')).toBeChecked();
    expect(radio('Иван', 'Не сможет прийти')).toBeChecked();
    expect(screen.getByLabelText(/Любимая песня/)).toHaveValue('Ария');

    fireEvent.change(screen.getByLabelText(/Любимая песня/), { target: { value: 'Кино' } });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить ответ' }));

    await screen.findByRole('heading', { name: 'Ответ сохранён' });
    expect(site.submitted()[0]?.body?.answers).toEqual([
      { questionId: Q_SONG, guestId: null, value: 'Кино' },
    ]);
  });

  it('отмена правки возвращает к сохранённому ответу', async () => {
    const site = fakeSite({ load: [ok(invitation({ response }))] });
    openLink();
    render(<InviteApp routeLocale="ru" fetch={site.fetch} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Изменить ответ' }));

    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));

    expect(screen.getByRole('heading', { name: 'Ответ сохранён' })).toBeInTheDocument();
    expect(site.submitted()).toHaveLength(0);
  });

  it('срок ответа прошёл: ответ виден, править его нельзя', async () => {
    const site = fakeSite({ load: [ok(invitation({ closed: true, response }))] });
    openLink();
    render(<InviteApp routeLocale="ru" fetch={site.fetch} />);

    expect(await screen.findByRole('heading', { name: 'Ответ сохранён' })).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent('Срок ответа прошёл');
    expect(screen.queryByRole('button', { name: 'Изменить ответ' })).not.toBeInTheDocument();
  });

  it('срок ответа прошёл, а ответа нет: формы нет', async () => {
    const site = fakeSite({ load: [ok(invitation({ closed: true }))] });
    openLink();
    render(<InviteApp routeLocale="ru" fetch={site.fetch} />);

    expect(await screen.findByRole('note')).toHaveTextContent('Срок ответа прошёл');
    expect(screen.queryByRole('button', { name: 'Отправить ответ' })).not.toBeInTheDocument();
  });

  it('до срока показывает, до какого числа ответить', async () => {
    const site = fakeSite({
      load: [ok(invitation({ rsvpDeadline: '2027-03-01T12:00:00.000Z' }))],
    });
    openLink();
    render(<InviteApp routeLocale="ru" fetch={site.fetch} />);

    expect(await screen.findByText(/Пожалуйста, ответьте до .*2027/)).toBeInTheDocument();
  });
});

describe('язык страницы', () => {
  it('язык из адреса: тексты, lang и переключатель', async () => {
    const site = fakeSite({ load: [ok(invitation())] });
    openLink('/en/invite');

    render(<InviteApp routeLocale="en" fetch={site.fetch} />);

    expect(await screen.findByText('Hello, Семья Ивановых!')).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('en');
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Send reply' })).toBeInTheDocument();
  });

  it('адрес без языка заменяется на язык браузера, токен не теряется', async () => {
    setBrowserLanguages(['en-GB']);
    const site = fakeSite({ load: [ok(invitation())] });
    openLink('/invite');

    render(<InviteApp routeLocale={null} fetch={site.fetch} />);

    expect(await screen.findByText(/^Hello,/)).toBeInTheDocument();
    expect(window.location.pathname).toBe('/en/invite');
    expect(window.location.hash).toBe('');
    expect(site.calls[0]?.authorization).toBe(`Bearer ${TOKEN}`);
  });

  it('неизвестный язык в адресе пропускается: берётся язык браузера', async () => {
    setBrowserLanguages(['ru-RU']);
    const site = fakeSite({ load: [ok(invitation())] });
    openLink('/xx/invite');

    render(<InviteApp routeLocale="xx" fetch={site.fetch} />);

    expect(await screen.findByText('Здравствуйте, Семья Ивановых!')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/ru/invite');
    expect(document.documentElement.lang).toBe('ru');
  });

  it('язык из ссылки важнее языка браузера', async () => {
    setBrowserLanguages(['en-US']);
    const site = fakeSite({ load: [ok(invitation())] });
    openLink('/ru/invite');

    render(<InviteApp routeLocale="ru" fetch={site.fetch} />);

    expect(await screen.findByText(/^Здравствуйте/)).toBeInTheDocument();
    expect(window.location.pathname).toBe('/ru/invite');
  });

  it('нет подходящего языка у браузера: основной язык свадьбы', async () => {
    setBrowserLanguages(['de-DE']);
    const site = fakeSite({ load: [ok(invitation({ languages: ['en', 'ru'] }))] });
    openLink('/invite');

    render(<InviteApp routeLocale={null} fetch={site.fetch} />);

    expect(await screen.findByText(/^Hello,/)).toBeInTheDocument();
    expect(window.location.pathname).toBe('/en/invite');
  });

  it('выбор гостя в переключателе запоминается и важнее ссылки; форма не сбрасывается', async () => {
    const site = fakeSite({ load: [ok(invitation()), ok(invitation())] });
    openLink('/ru/invite');
    const first = render(<InviteApp routeLocale="ru" fetch={site.fetch} />);
    await screen.findByText(/^(Здравствуйте|Hello),/);
    fireEvent.click(radio('Мария Иванова', 'Придёт'));

    fireEvent.click(screen.getByRole('button', { name: 'English' }));

    expect(screen.getByText(/^Hello,/)).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('en');
    expect(window.location.pathname).toBe('/en/invite');
    expect(radio('Мария Иванова', 'Will attend')).toBeChecked();
    expect(window.localStorage.length).toBe(1);

    // в другой раз ссылка ведёт на русский, но гость уже выбрал английский
    first.unmount();
    openLink('/ru/invite', '');
    render(<InviteApp routeLocale="ru" fetch={site.fetch} />);

    expect(await screen.findByText(/^Hello,/)).toBeInTheDocument();
    expect(window.location.pathname).toBe('/en/invite');
  });

  it('текст вопроса и вариантов — на языке гостя, а если перевода нет — на основном', async () => {
    const question: GuestInvitation['questions'][number] = {
      ...dietQuestion,
      options: [{ value: 'meat', label: { ru: 'Мясо' } }],
    };
    const site = fakeSite({ load: [ok(invitation({ questions: [question] }))] });
    openLink('/en/invite');

    render(<InviteApp routeLocale="en" fetch={site.fetch} />);
    await screen.findByText(/^Hello,/);
    fireEvent.click(radio('Мария Иванова', 'Will attend'));

    expect(screen.getByRole('group', { name: /What do you eat\?/ })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Мясо' })).toBeInTheDocument();
  });

  it('свадьба на одном языке: переключателя нет', async () => {
    const site = fakeSite({ load: [ok(invitation({ languages: ['ru'] }))] });
    openLink();

    render(<InviteApp routeLocale="ru" fetch={site.fetch} />);
    await screen.findByText(/^(Здравствуйте|Hello),/);

    expect(screen.queryByRole('group', { name: 'Язык' })).not.toBeInTheDocument();
  });

  it('запрещённое хранилище не ломает страницу', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    const site = fakeSite({ load: [ok(invitation())] });
    openLink();

    render(<InviteApp routeLocale="ru" fetch={site.fetch} />);

    expect(await screen.findByText('Здравствуйте, Семья Ивановых!')).toBeInTheDocument();
    // токен прочитан из адреса, хотя сохранить его некуда
    expect(site.calls[0]?.authorization).toBe(`Bearer ${TOKEN}`);
  });
});
