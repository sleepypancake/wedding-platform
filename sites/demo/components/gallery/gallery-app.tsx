'use client';

/* eslint-disable @next/next/no-img-element -- ссылки на фото временные и подписанные API: оптимизатор Next.js к ним не подходит */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PublicAlbum, PublicAlbumPhotos } from '@wedding/contracts';
import {
  browserLanguages,
  captureToken,
  createGalleryClient,
  forgetAlbumAccess,
  forgetToken,
  matchLocale,
  pickLocale,
  readAlbumAccess,
  readChosenLocale,
  saveAlbumAccess,
  saveChosenLocale,
  type FetchLike,
  type GalleryFailure,
  type UploadTransport,
} from '@wedding/site-kit';
import { galleryMessagesFor } from '@/lib/gallery/messages';
import { SITE_LOCALES } from '@/lib/invite/messages';
import { LanguageSwitcher } from '../invite/language-switcher';
import { StatusCard } from '../invite/status-card';
import { Lightbox } from './lightbox';
import { PasswordForm, type UnlockOutcome } from './password-form';
import { UploadPanel } from './upload-panel';

type ProblemKind = 'network-error' | 'server-error' | 'rate-limited' | 'not-found';

type View =
  | { kind: 'loading' }
  | { kind: 'problem'; problem: ProblemKind }
  | { kind: 'ready'; albums: PublicAlbum[] };

type AlbumView =
  | { kind: 'loading' }
  | { kind: 'locked' }
  | { kind: 'problem'; problem: ProblemKind }
  | { kind: 'ready'; data: PublicAlbumPhotos };

// Хранилища бывают запрещены настройками браузера: даже обращение к ним может бросить ошибку
function browserStorage(kind: 'sessionStorage' | 'localStorage'): Storage | null {
  try {
    return window[kind];
  } catch {
    return null;
  }
}

const toProblem = (kind: GalleryFailure): ProblemKind =>
  kind === 'network-error' || kind === 'rate-limited' || kind === 'not-found'
    ? kind
    : 'server-error';

// Ссылки на файлы живут недолго: страница обновляет их до того, как они перестанут работать
const REFRESH_MARGIN_MS = 30_000;
const MAX_TIMER_MS = 2 ** 31 - 1;

export function GalleryApp({
  routeLocale,
  fetch: fetchApi,
  upload,
}: {
  // язык из адреса; null — адрес без языка
  routeLocale: string | null;
  // для тестов; по умолчанию — fetch и XMLHttpRequest браузера
  fetch?: FetchLike;
  upload?: UploadTransport;
}) {
  const [locale, setLocale] = useState(matchLocale(routeLocale, SITE_LOCALES) ?? 'ru');
  const [view, setView] = useState<View>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [token, setToken] = useState<string | null>(null);

  const client = useMemo(
    () =>
      createGalleryClient({
        fetch: fetchApi ?? ((input, init) => window.fetch(input, init)),
        upload,
      }),
    [fetchApi, upload],
  );

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const session = browserStorage('sessionStorage');
      // токен приглашения нужен гостю, чтобы видеть закрытые альбомы и загружать фото
      const captured = captureToken({
        location: window.location,
        history: window.history,
        storage: session,
      });

      let result = await client.albums(captured);
      let active = captured;
      // ссылка перестала работать: открытые альбомы всё равно показываем
      if (captured && result.kind === 'not-found') {
        forgetToken(session);
        active = null;
        result = await client.albums(null);
      }
      if (cancelled) return;

      setToken(active);
      setLocale(
        pickLocale({
          supported: SITE_LOCALES,
          chosen: readChosenLocale(browserStorage('localStorage')),
          fromLink: routeLocale,
          browser: browserLanguages(typeof navigator === 'undefined' ? null : navigator),
        }),
      );
      setView(
        result.kind === 'ok'
          ? { kind: 'ready', albums: result.data.albums }
          : { kind: 'problem', problem: toProblem(result.kind) },
      );
    })();

    return () => {
      cancelled = true;
    };
  }, [client, routeLocale, attempt]);

  const resolved = view.kind !== 'loading';
  useEffect(() => {
    document.documentElement.lang = locale;
    const path = `/${locale}/gallery`;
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

  const messages = galleryMessagesFor(locale);

  return (
    <main className="invite gallery">
      <LanguageSwitcher
        label={messages.languageLabel}
        locales={SITE_LOCALES}
        current={locale}
        onChange={changeLocale}
      />
      <noscript>
        <p className="invite-card">{messages.noscript}</p>
      </noscript>
      <h1>{messages.pageTitle}</h1>
      {view.kind === 'loading' ? <StatusCard title={messages.loading} busy /> : null}
      {view.kind === 'problem' ? (
        <StatusCard
          title={messages.problems[view.problem].title}
          text={messages.problems[view.problem].text}
          action={{ label: messages.retry, onClick: reload }}
        />
      ) : null}
      {view.kind === 'ready' ? (
        <Albums albums={view.albums} token={token} client={client} messages={messages} />
      ) : null}
      {view.kind === 'ready' && token ? (
        <UploadPanel client={client} token={token} messages={messages} />
      ) : null}
    </main>
  );
}

function Albums({
  albums,
  token,
  client,
  messages,
}: {
  albums: PublicAlbum[];
  token: string | null;
  client: ReturnType<typeof createGalleryClient>;
  messages: ReturnType<typeof galleryMessagesFor>;
}) {
  const [albumId, setAlbumId] = useState<string | null>(albums[0]?.id ?? null);
  // состояние помнит, какому альбому принадлежит: для другого альбома это «загрузка»
  const [shown, setShown] = useState<{ forId: string; view: AlbumView } | null>(null);
  const [opened, setOpened] = useState<number | null>(null);
  const [version, setVersion] = useState(0);
  const openerRef = useRef<HTMLElement | null>(null);

  const selected = albums.find((candidate) => candidate.id === albumId) ?? null;

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const albumId = selected.id;
    const show = (view: AlbumView) => setShown({ forId: albumId, view });

    void (async () => {
      const storage = browserStorage('sessionStorage');
      const access = readAlbumAccess(storage, albumId);

      // альбом с паролем без отметки доступа открывается только после ввода пароля
      if (selected.locked && !access) {
        show({ kind: 'locked' });
        return;
      }

      const result = await client.photos(albumId, { token, access });
      if (cancelled) return;
      if (result.kind === 'not-found' && selected.locked) {
        // отметка устарела или отозвана: пароль нужно ввести снова
        forgetAlbumAccess(storage, albumId);
        show({ kind: 'locked' });
        return;
      }
      if (result.kind !== 'ok') {
        show({ kind: 'problem', problem: toProblem(result.kind) });
        return;
      }
      show({ kind: 'ready', data: result.data });
      const wait = Date.parse(result.data.linksExpireAt) - Date.now() - REFRESH_MARGIN_MS;
      if (Number.isFinite(wait)) {
        timer = setTimeout(
          () => setVersion((value) => value + 1),
          Math.min(Math.max(wait, 1000), MAX_TIMER_MS),
        );
      }
    })();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [client, selected, token, version]);

  // при плановом обновлении ссылок открытое фото не закрываем: прежний вид остаётся, пока идёт запрос
  const album: AlbumView = shown && shown.forId === selected?.id ? shown.view : { kind: 'loading' };

  async function unlock(password: string): Promise<UnlockOutcome> {
    if (!selected) return 'failed';
    const result = await client.unlock(selected.id, password);
    if (result.kind === 'ok') {
      saveAlbumAccess(browserStorage('sessionStorage'), selected.id, result.data);
      setVersion((value) => value + 1);
      return 'ok';
    }
    // API не отличает неверный пароль от скрытого альбома: для гостя это «пароль не подошёл»
    return result.kind === 'not-found' ? 'wrong' : 'failed';
  }

  function openPhoto(index: number, element: HTMLElement) {
    openerRef.current = element;
    setOpened(index);
  }

  function closePhoto() {
    setOpened(null);
    openerRef.current?.focus();
  }

  if (albums.length === 0) return <p className="invite-card">{messages.empty}</p>;

  return (
    <section>
      {albums.length > 1 ? (
        <div className="gallery-albums" role="group" aria-label={messages.albumsLabel}>
          {albums.map((candidate) => (
            <button
              key={candidate.id}
              type="button"
              aria-pressed={candidate.id === albumId}
              onClick={() => {
                setOpened(null);
                setAlbumId(candidate.id);
              }}
            >
              {messages.albumOption(candidate.name, candidate.photoCount)}
              {candidate.locked ? <span className="invite-sub"> · {messages.locked}</span> : null}
            </button>
          ))}
        </div>
      ) : null}

      {selected ? <h2>{selected.name}</h2> : null}

      {album.kind === 'loading' ? <p role="status">{messages.loading}</p> : null}
      {album.kind === 'locked' ? (
        <PasswordForm key={selected?.id} messages={messages} onSubmit={unlock} />
      ) : null}
      {album.kind === 'problem' ? (
        <StatusCard
          title={messages.problems[album.problem].title}
          text={messages.problems[album.problem].text}
          action={{ label: messages.retry, onClick: () => setVersion((value) => value + 1) }}
        />
      ) : null}
      {album.kind === 'ready' && album.data.photos.length === 0 ? (
        <p>{messages.albumEmpty}</p>
      ) : null}
      {album.kind === 'ready' && album.data.photos.length > 0 ? (
        <>
          <ul className="gallery-grid" aria-label={messages.photosLabel}>
            {album.data.photos.map((photo, index, all) => (
              <li key={photo.id} style={{ aspectRatio: `${photo.width} / ${photo.height}` }}>
                <button
                  type="button"
                  aria-label={messages.openPhoto(index + 1, all.length)}
                  onClick={(event) => openPhoto(index, event.currentTarget)}
                >
                  {/* известные размеры и ленивая загрузка: сетка не прыгает и не грузит лишнего */}
                  <img
                    src={photo.thumbUrl}
                    width={photo.width}
                    height={photo.height}
                    loading="lazy"
                    alt=""
                  />
                </button>
              </li>
            ))}
          </ul>
          {opened !== null ? (
            <Lightbox
              photos={album.data.photos}
              index={opened}
              messages={messages}
              onChange={setOpened}
              onClose={closePhoto}
            />
          ) : null}
        </>
      ) : null}
    </section>
  );
}
