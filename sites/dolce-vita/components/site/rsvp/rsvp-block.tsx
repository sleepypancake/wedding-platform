'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { GuestInvitation, GuestResponse, SubmitRsvpRequest } from '@wedding/contracts';
import {
  captureToken,
  createInvitationClient,
  forgetToken,
  type FetchLike,
  type InvitationResult,
} from '@wedding/site-kit';
import type { RsvpSample } from '@/content/fixtures/rsvp';
import { uiFor, type RsvpUi } from '@/content/ui';
import type { RsvpProblem, RsvpSubmitFailure } from '@/content/ui';
import { formatMoment } from '@/lib/invite/format';
import type { SiteLocale } from '@/site.config';
import { RsvpForm } from './rsvp-form';
import { SavedView } from './saved-view';

// Островок блока «Вы будете с нами?» (план rsvp-site, ADR-01): главная остаётся серверной и
// кэшируемой, а данные семьи приходят сюда только через маршруты сайта /api/guest/* и в кэш
// страницы не попадают.

type View =
  // до запуска JavaScript: на странице только <noscript>
  | { kind: 'pending' }
  // личной ссылки нет: формы, которую мог бы отправить любой посетитель, тоже нет
  | { kind: 'no-link' }
  | { kind: 'loading' }
  | { kind: 'problem'; problem: RsvpProblem }
  | { kind: 'ready'; invitation: GuestInvitation };

// Хранилища бывают запрещены настройками браузера: даже обращение к ним может бросить ошибку
function sessionStore(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

// true только в браузере после гидратации; на сервере и при гидратации — false
const subscribeNothing = () => () => {};
const useInBrowser = () =>
  useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  );

const toProblem = (kind: Exclude<InvitationResult['kind'], 'ok'>): RsvpProblem =>
  kind === 'conflict' || kind === 'rejected' ? 'server-error' : kind;

function sampleView(sample: RsvpSample): View {
  switch (sample.state) {
    case 'form':
    case 'solo':
    case 'saved':
    case 'closed':
      return { kind: 'ready', invitation: sample.invitation };
    case 'no-link':
    case 'loading':
      return { kind: sample.state };
    default:
      return { kind: 'problem', problem: sample.state };
  }
}

// Ответ образца: как его вернул бы API, но без API — до перезагрузки страницы
function sampleSaved(invitation: GuestInvitation, request: SubmitRsvpRequest): GuestInvitation {
  const response: GuestResponse = {
    submittedAt: new Date().toISOString(),
    guests: request.guests.map((guest) => ({
      guestId: guest.guestId,
      attendance: guest.attendance,
      plusOne: guest.plusOne ?? false,
      plusOneName: guest.plusOneName ?? null,
    })),
    answers: request.answers.map((answer) => ({
      questionId: answer.questionId,
      guestId: answer.guestId ?? null,
      value: answer.value,
    })),
  };
  return { ...invitation, response };
}

export function RsvpBlock({
  locale,
  focus = false,
  sample = null,
  fetch: fetchApi,
}: {
  locale: SiteLocale;
  // страница открыта по личной ссылке (/invite): блок прокручивается к себе, когда готов
  focus?: boolean;
  // образец для портфолио (CONTENT_SOURCE=fixtures): в API не ходит
  sample?: RsvpSample | null;
  // для тестов; по умолчанию — fetch браузера
  fetch?: FetchLike;
}) {
  const ui = uiFor(locale).rsvp;
  // и образец, и семья по ссылке появляются только в браузере: даты показываются в часовом
  // поясе гостя, а без JavaScript на месте формы — <noscript>
  const [loaded, setView] = useState<View>({ kind: 'pending' });
  const inBrowser = useInBrowser();
  const view: View = sample ? (inBrowser ? sampleView(sample) : { kind: 'pending' }) : loaded;
  const [attempt, setAttempt] = useState(0);
  const tokenRef = useRef<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const scrolledRef = useRef(false);

  const client = useMemo(
    () =>
      createInvitationClient({ fetch: fetchApi ?? ((input, init) => window.fetch(input, init)) }),
    [fetchApi],
  );

  useEffect(() => {
    if (sample) return;
    let cancelled = false;

    void (async () => {
      // токен из фрагмента читается и убирается из адреса; на / и после перезагрузки —
      // из sessionStorage этой вкладки
      const store = sessionStore();
      const token = captureToken({
        location: window.location,
        history: window.history,
        storage: store,
      });
      tokenRef.current = token;
      if (!token) {
        setView({ kind: 'no-link' });
        return;
      }

      setView({ kind: 'loading' });
      const result = await client.load(token);
      if (cancelled) return;
      // мёртвую ссылку не нужно проверять снова при каждом заходе в этой вкладке
      if (result.kind === 'invalid-link') forgetToken(store);
      setView(
        result.kind === 'ok'
          ? { kind: 'ready', invitation: result.invitation }
          : { kind: 'problem', problem: toProblem(result.kind) },
      );
    })();

    return () => {
      cancelled = true;
    };
  }, [client, sample, attempt]);

  // по личной ссылке гость сразу видит свой блок: один раз, когда он уже не пустой
  const settled = view.kind !== 'pending' && view.kind !== 'loading';
  useEffect(() => {
    if (!focus || !settled || scrolledRef.current) return;
    scrolledRef.current = true;
    rootRef.current?.closest('section')?.scrollIntoView({ block: 'start' });
  }, [focus, settled]);

  // образец заново «загружается» тем же состоянием; семья — новым запросом
  const reload = useCallback(() => {
    if (!sample) setView({ kind: 'loading' });
    setAttempt((value) => value + 1);
  }, [sample]);

  const submit = useCallback(
    async (invitation: GuestInvitation, request: SubmitRsvpRequest): Promise<InvitationResult> => {
      if (sample) return { kind: 'ok', invitation: sampleSaved(invitation, request) };
      const token = tokenRef.current;
      return token ? client.submit(token, request) : { kind: 'invalid-link' };
    },
    [client, sample],
  );

  return (
    <div ref={rootRef} className="rsvp-block">
      {/* без JavaScript форма не работает: об этом говорим прямо, а не вечной «загрузкой» */}
      <noscript>
        <p className="rsvp-note">{ui.noscript}</p>
      </noscript>
      {view.kind === 'no-link' ? <p className="rsvp-note">{ui.noLink}</p> : null}
      {view.kind === 'loading' ? (
        <p className="rsvp-note" role="status" aria-busy="true">
          {ui.loading}
        </p>
      ) : null}
      {view.kind === 'problem' ? (
        <ProblemNote ui={ui} problem={view.problem} onRetry={reload} />
      ) : null}
      {view.kind === 'ready' ? (
        <FamilyView
          // свежая загрузка — свежее состояние формы
          key={attempt}
          initial={view.invitation}
          locale={locale}
          ui={ui}
          submit={submit}
          onReload={reload}
        />
      ) : null}
    </div>
  );
}

function ProblemNote({
  ui,
  problem,
  onRetry,
}: {
  ui: RsvpUi;
  problem: RsvpProblem;
  onRetry: () => void;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  // после сбоя фокус переходит к сообщению: читалке экрана его озвучат
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [problem]);

  return (
    <div className="rsvp-problem" role="alert">
      <h3 ref={headingRef} tabIndex={-1} className="rsvp-problem-title">
        {ui.problems[problem].title}
      </h3>
      <p className="body-text">{ui.problems[problem].text}</p>
      {problem === 'invalid-link' ? null : (
        <button type="button" className="rsvp-button rsvp-button-quiet" onClick={onRetry}>
          {ui.retry}
        </button>
      )}
    </div>
  );
}

function FamilyView({
  initial,
  locale,
  ui,
  submit,
  onReload,
}: {
  initial: GuestInvitation;
  locale: SiteLocale;
  ui: RsvpUi;
  submit: (invitation: GuestInvitation, request: SubmitRsvpRequest) => Promise<InvitationResult>;
  onReload: () => void;
}) {
  const [invitation, setInvitation] = useState(initial);
  const [editing, setEditing] = useState(initial.response === null && !initial.closed);
  const [justSaved, setJustSaved] = useState(false);

  const handleSubmit = useCallback(
    async (request: SubmitRsvpRequest): Promise<RsvpSubmitFailure | null> => {
      const result = await submit(invitation, request);
      if (result.kind !== 'ok') return result.kind;
      setInvitation(result.invitation);
      setEditing(false);
      setJustSaved(true);
      return null;
    },
    [invitation, submit],
  );

  return (
    <div className="rsvp-family">
      <p className="rsvp-greeting">{ui.greeting(invitation.householdName)}</p>
      {invitation.rsvpDeadline && !invitation.closed ? (
        <p className="rsvp-hint">{ui.deadline(formatMoment(invitation.rsvpDeadline, locale))}</p>
      ) : null}
      {invitation.closed ? (
        <p className="rsvp-note" role="note">
          {ui.closed}
        </p>
      ) : null}

      {editing ? (
        <RsvpForm
          // у каждой правки своё состояние формы, заполненное из сохранённого ответа
          key={invitation.response?.submittedAt ?? 'new'}
          invitation={invitation}
          locale={locale}
          ui={ui}
          onSubmit={handleSubmit}
          onCancel={invitation.response ? () => setEditing(false) : undefined}
          onReload={onReload}
        />
      ) : (
        <SavedView
          invitation={invitation}
          locale={locale}
          ui={ui}
          announce={justSaved}
          onEdit={invitation.closed ? null : () => setEditing(true)}
        />
      )}
    </div>
  );
}
