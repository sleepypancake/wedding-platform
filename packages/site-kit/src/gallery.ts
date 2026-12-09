import type {
  GuestUpload,
  GuestUploads,
  PublicAlbumPhotos,
  PublicGallery,
  UnlockAlbumResponse,
} from '@wedding/contracts';
import { ALBUM_ACCESS_HEADER } from '@wedding/contracts';
import type { FetchLike } from './api.js';

// Что страница галереи узнаёт об исходе запроса к серверу сайта свадьбы. Браузер гостя к API не
// ходит (ADR-01 приглашений, ADR-03 галереи): запросы идут на маршруты самого сайта.
export type GalleryFailure =
  // нет, закрыт, неверный пароль, ссылка не работает — API не различает (ADR-03)
  | 'not-found'
  // загрузка выключена или достигнут предел
  | 'conflict'
  | 'too-large'
  // не JPEG, PNG или WebP, либо слишком много пикселей
  | 'unsupported'
  | 'rejected'
  | 'rate-limited'
  | 'network-error'
  | 'server-error';

export type GalleryResult<T> = { kind: 'ok'; data: T } | { kind: GalleryFailure };

export function classifyGalleryStatus(status: number): GalleryFailure {
  if (status === 404) return 'not-found';
  if (status === 409) return 'conflict';
  if (status === 413) return 'too-large';
  if (status === 422) return 'unsupported';
  if (status === 400) return 'rejected';
  if (status === 429) return 'rate-limited';
  return 'server-error';
}

// Передача файла с прогрессом: в браузере XMLHttpRequest, в тестах замена
export interface UploadRequest {
  url: string;
  headers: Record<string, string>;
  body: Blob;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

export type UploadTransport = (
  request: UploadRequest,
) => Promise<{ status: number; json(): Promise<unknown> }>;

// fetch не умеет сообщать о ходе отправки, поэтому файл уходит через XMLHttpRequest
export const xhrTransport: UploadTransport = (request) =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', request.url);
    for (const [name, value] of Object.entries(request.headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) request.onProgress?.(event.loaded / event.total);
    };
    xhr.onload = () =>
      resolve({
        status: xhr.status,
        json: async () => JSON.parse(xhr.responseText) as unknown,
      });
    xhr.onerror = () => reject(new Error('network'));
    xhr.ontimeout = () => reject(new Error('network'));
    xhr.onabort = () => reject(new Error('aborted'));
    request.signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.send(request.body);
  });

export interface GalleryClientOptions {
  fetch: FetchLike;
  // маршруты сайта, по умолчанию /api
  basePath?: string;
  timeoutMs?: number;
  upload?: UploadTransport;
  // повторы загрузки при сбое сети; в тестах без ожидания
  retryDelayMs?: (attempt: number) => number;
  retries?: number;
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

export function createGalleryClient({
  fetch,
  basePath = '/api',
  timeoutMs = 15_000,
  upload = xhrTransport,
  retries = 2,
  retryDelayMs = (attempt) => 1000 * attempt,
}: GalleryClientOptions) {
  async function json<T>(
    path: string,
    init: { method?: string; headers?: Record<string, string>; body?: string },
    expect: 200 | 201 | 204 = 200,
  ): Promise<GalleryResult<T>> {
    try {
      const response = await fetch(`${basePath}${path}`, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.status === expect) {
        return { kind: 'ok', data: (expect === 204 ? null : await response.json()) as T };
      }
      return { kind: classifyGalleryStatus(response.status) };
    } catch {
      return { kind: 'network-error' };
    }
  }

  const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  return {
    // открытые альбомы или, с токеном приглашения, ещё и «только по приглашению»
    albums: (token: string | null) =>
      token
        ? json<PublicGallery>('/gallery/guest', { method: 'GET', headers: bearer(token) })
        : json<PublicGallery>('/gallery/public', { method: 'GET' }),

    photos: (albumId: string, credentials: { token?: string | null; access?: string | null }) =>
      json<PublicAlbumPhotos>(`/gallery/albums/${encodeURIComponent(albumId)}`, {
        method: 'GET',
        headers: {
          ...(credentials.token ? bearer(credentials.token) : {}),
          ...(credentials.access ? { [ALBUM_ACCESS_HEADER]: credentials.access } : {}),
        },
      }),

    unlock: (albumId: string, password: string) =>
      json<UnlockAlbumResponse>(`/gallery/albums/${encodeURIComponent(albumId)}/unlock`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password }),
      }),

    uploads: (token: string) =>
      json<GuestUploads>('/guest/uploads', { method: 'GET', headers: bearer(token) }),

    deleteUpload: (token: string, photoId: string) =>
      json<null>(
        `/guest/uploads/${encodeURIComponent(photoId)}`,
        { method: 'DELETE', headers: bearer(token) },
        204,
      ),

    // Один файл на запрос. Повторяем только сбой сети, до ответа сервера. Ошибку сервера не повторяем:
    // фото могло уже сохраниться, и повтор дал бы дубль; гость повторит вручную.
    async uploadPhoto(
      token: string,
      file: Blob,
      {
        onProgress,
        signal,
      }: { onProgress?: (fraction: number) => void; signal?: AbortSignal } = {},
    ): Promise<GalleryResult<GuestUpload>> {
      let last: GalleryFailure = 'network-error';

      for (let attempt = 0; attempt <= retries; attempt += 1) {
        if (attempt > 0) await sleep(retryDelayMs(attempt));
        if (signal?.aborted) return { kind: 'network-error' };
        onProgress?.(0);
        try {
          const response = await upload({
            url: `${basePath}/guest/uploads`,
            // тип берётся из файла: сервер всё равно определяет его по содержимому
            headers: { ...bearer(token), 'content-type': file.type || 'application/octet-stream' },
            body: file,
            onProgress,
            signal,
          });
          if (response.status === 201) {
            return { kind: 'ok', data: (await response.json()) as GuestUpload };
          }
          last = classifyGalleryStatus(response.status);
          return { kind: last };
        } catch {
          last = 'network-error';
        }
      }

      return { kind: last };
    },
  };
}

export type GalleryClient = ReturnType<typeof createGalleryClient>;
