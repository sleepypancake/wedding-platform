'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GuestInvitation, SubmitRsvpRequest } from '@wedding/contracts';
import {
  browserLanguages,
  captureToken,
  createInvitationClient,
  forgetToken,
  matchLocale,
  pickLocale,
  readChosenLocale,
  saveChosenLocale,
  type FetchLike,
  type InvitationResult,
} from '@wedding/site-kit';
import { formatMoment } from '@/lib/invite/format';
import { SITE_LOCALES, messagesFor, type Messages } from '@/lib/invite/messages';
import { LanguageSwitcher } from './language-switcher';
import { RsvpForm, type SubmitFailure } from './rsvp-form';
import { SavedView } from './saved-view';
import { StatusCard } from './status-card';

type Problem = Exclude<SubmitFailure, 'conflict' | 'rejected'>;

type View =
  | { kind: 'loading' }
  | { kind: 'problem'; problem: Problem }
  | { kind: 'ready'; invitation: GuestInvitation };

// Хранилища бывают запрещены настройками браузера: даже обращение к ним может бросить ошибку
function browserStorage(kind: 'sessionStorage' | 'localStorage'): Storage | null {
  try {
    return window[kind];
  } catch {
    return null;
  }
}

// Языки, на которых страницу можно показать этой свадьбе: пересечение с языками сайта
function supportedFor(invitation: GuestInvitation | null): string[] {
  const common = SITE_LOCALES.filter((locale) => invitation?.languages.includes(locale));
  return common.length > 0 ? common : [...SITE_LOCALES];
}

function chooseLocale(routeLocale: string | null, invitation: GuestInvitation | null): string {
  return pickLocale({
    supported: supportedFor(invitation),
    chosen: readChosenLocale(browserStorage('localStorage')),
    fromLink: routeLocale,
    browser: browserLanguages(typeof navigator === 'undefined' ? null : navigator),
    fallback: invitation?.languages[0],
  });
}

const toProblem = (kind: Exclude<InvitationResult['kind'], 'ok'>): Problem =>
  kind === 'conflict' || kind === 'rejected' ? 'server-error' : kind;

export function InviteApp({
  routeLocale,
  fetch: fetchApi,
}: {
  // язык из адреса; null — адрес без языка, неизвестный язык тоже пропускается
  routeLocale: string | null;
  // для тестов; по умолчанию — fetch браузера
  fetch?: FetchLike;
}) {
  const [locale, setLocale] = useState(matchLocale(routeLocale, SITE_LOCALES) ?? 'ru');
  const [view, setView] = useState<View>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const tokenRef = useRef<string | null>(null);

  const client = useMemo(
    () =>
      createInvitationClient({ fetch: fetchApi ?? ((input, init) => window.fetch(input, init)) }),
    [fetchApi],
  );

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      // токен из фрагмента читается и убирается из адреса; при повторе берётся из sessionStorage
      const token = captureToken({
        location: window.location,
        history: window.history,
        storage: browserStorage('sessionStorage'),
      });
      tokenRef.current = token;

      const result: InvitationResult = token ? await client.load(token) : { kind: 'invalid-link' };
      if (cancelled) return;

      // мёртвую ссылку не нужно проверять снова при каждом заходе в этой вкладке
      if (result.kind === 'invalid-link') forgetToken(browserStorage('sessionStorage'));
      const invitation = result.kind === 'ok' ? result.invitation : null;
      setLocale(chooseLocale(routeLocale, invitation));
      setView(
        invitation
          ? { kind: 'ready', invitation }
          : {
              kind: 'problem',
              problem: toProblem(result.kind as Exclude<typeof result.kind, 'ok'>),
            },
      );
    })();

    return () => {
      cancelled = true;
    };
  }, [client, routeLocale, attempt]);

  const resolved = view.kind !== 'loading';
  // язык страницы и адрес следуют за выбранным языком, но не раньше, чем он выбран
  useEffect(() => {
    document.documentElement.lang = locale;
    const path = `/${locale}/invite`;
    if (resolved && window.location.pathname !== path) {
      window.history.replaceState(window.history.state, '', `${path}${window.location.search}`);
    }
  }, [locale, resolved]);

  const reload = useCallback(() => {
    setView({ kind: 'loading' });
    setAttempt((value) => value + 1);
  }, []);

  const changeLocale = useCallback((next: string) => {
    saveChosenLocale(browserStorage('localStorage'), next);
    setLocale(next);
  }, []);

  const submit = useCallback(
    async (request: SubmitRsvpRequest): Promise<InvitationResult> => {
      const token = tokenRef.current;
      return token ? client.submit(token, request) : { kind: 'invalid-link' };
    },
    [client],
  );

  const messages = messagesFor(locale);
  const supported = supportedFor(view.kind === 'ready' ? view.invitation : null);

  return (
    <main className="invite">
      <LanguageSwitcher
        label={messages.languageLabel}
        locales={supported}
        current={locale}
        onChange={changeLocale}
      />
      {/* без JavaScript форма не работает: об этом говорим прямо, а не вечной «загрузкой» */}
      <noscript>
        <p className="invite-card">{messages.noscript}</p>
      </noscript>
      {view.kind === 'loading' ? <StatusCard title={messages.loading} busy /> : null}
      {view.kind === 'problem' ? (
        <StatusCard
          title={messages.problems[view.problem].title}
          text={messages.problems[view.problem].text}
          action={
            view.problem === 'invalid-link' ? undefined : { label: messages.retry, onClick: reload }
          }
        />
      ) : null}
      {view.kind === 'ready' ? (
        <InvitationView
          invitation={view.invitation}
          locale={locale}
          messages={messages}
          submit={submit}
          onReload={reload}
        />
      ) : null}
    </main>
  );
}

function InvitationView({
  invitation: initial,
  locale,
  messages,
  submit,
  onReload,
}: {
  invitation: GuestInvitation;
  locale: string;
  messages: Messages;
  submit: (request: SubmitRsvpRequest) => Promise<InvitationResult>;
  onReload: () => void;
}) {
  const [invitation, setInvitation] = useState(initial);
  const [editing, setEditing] = useState(initial.response === null && !initial.closed);
  const [justSaved, setJustSaved] = useState(false);

  const handleSubmit = useCallback(
    async (request: SubmitRsvpRequest): Promise<SubmitFailure | null> => {
      const result = await submit(request);
      if (result.kind !== 'ok') return result.kind;
      setInvitation(result.invitation);
      setEditing(false);
      setJustSaved(true);
      return null;
    },
    [submit],
  );

  return (
    <article>
      <header>
        <h1>{messages.greeting(invitation.householdName)}</h1>
        <p>{messages.invitedTo(invitation.weddingName)}</p>
        {invitation.rsvpDeadline && !invitation.closed ? (
          <p>{messages.deadline(formatMoment(invitation.rsvpDeadline, locale))}</p>
        ) : null}
        {invitation.closed ? <p role="note">{messages.closed}</p> : null}
      </header>

      {editing ? (
        <RsvpForm
          // у каждой правки своё состояние формы, заполненное из сохранённого ответа
          key={invitation.response?.submittedAt ?? 'new'}
          invitation={invitation}
          locale={locale}
          messages={messages}
          onSubmit={handleSubmit}
          onCancel={invitation.response ? () => setEditing(false) : undefined}
          onReload={onReload}
        />
      ) : (
        <SavedView
          invitation={invitation}
          locale={locale}
          messages={messages}
          announce={justSaved}
          onEdit={invitation.closed ? null : () => setEditing(true)}
        />
      )}
    </article>
  );
}
