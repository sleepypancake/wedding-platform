/* eslint-disable @next/next/no-img-element -- ссылки на фото временные и подписанные API: оптимизатор Next.js к ним не подходит */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GuestUpload, GuestUploads } from '@wedding/contracts';
import {
  createUploadQueue,
  type GalleryClient,
  type UploadItem,
  type UploadQueue,
} from '@wedding/site-kit';
import type { GalleryMessages } from '@/lib/gallery/messages';

// Загрузка фото гостем: файлы уходят по одному, у каждого свой прогресс и своя ошибка;
// ниже — свои уже загруженные фото со статусом проверки (ADR-02)
export function UploadPanel({
  client,
  token,
  messages,
}: {
  client: GalleryClient;
  token: string;
  messages: GalleryMessages;
}) {
  const [uploads, setUploads] = useState<GuestUploads | null>(null);
  const [items, setItems] = useState<readonly UploadItem<GuestUpload>[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    const result = await client.uploads(token);
    if (result.kind === 'ok') setUploads(result.data);
  }, [client, token]);

  useEffect(() => {
    let cancelled = false;
    void client.uploads(token).then((result) => {
      if (!cancelled && result.kind === 'ok') setUploads(result.data);
    });
    return () => {
      cancelled = true;
    };
  }, [client, token]);

  const queue: UploadQueue<GuestUpload> = useMemo(
    () =>
      createUploadQueue({
        send: (file, onProgress) => client.uploadPhoto(token, file, { onProgress }),
        onChange: setItems,
      }),
    [client, token],
  );

  async function choose(files: FileList | null) {
    if (!files || files.length === 0) return;
    setNotice(null);
    await queue.add(Array.from(files));
    // выбранные файлы можно выбрать заново, даже если они те же
    if (inputRef.current) inputRef.current.value = '';
    await refresh();
  }

  async function remove(id: string) {
    const result = await client.deleteUpload(token, id);
    setNotice(result.kind === 'ok' ? messages.deleted : messages.deleteFailed);
    if (result.kind === 'ok') await refresh();
  }

  // готовые файлы переезжают в список «Ваши фото», из очереди их убираем
  useEffect(() => {
    for (const item of items) if (item.state === 'done') queue.dismiss(item.id);
  }, [items, queue]);

  if (!uploads?.enabled) return null;

  const limitReached = uploads.remaining <= 0;
  const busy = items.some((item) => item.state === 'uploading' || item.state === 'waiting');

  return (
    <section className="gallery-upload" aria-labelledby="gallery-upload-title">
      <h2 id="gallery-upload-title">{messages.uploadTitle}</h2>
      <p>{messages.uploadHint}</p>
      <p className="invite-sub">
        {limitReached ? messages.uploadLimitReached : messages.uploadRemaining(uploads.remaining)}
      </p>
      <p className="invite-sub" id="gallery-upload-formats">
        {messages.uploadFormats}
      </p>
      <input
        ref={inputRef}
        id="gallery-upload-input"
        className="gallery-file-input"
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp"
        disabled={limitReached}
        aria-describedby="gallery-upload-formats"
        onChange={(event) => void choose(event.target.files)}
      />
      <label
        htmlFor="gallery-upload-input"
        className="invite-button gallery-file-label"
        aria-disabled={limitReached}
      >
        {messages.chooseFiles}
      </label>

      {items.length > 0 ? (
        <ul className="gallery-queue" aria-busy={busy}>
          {items.map((item) => (
            <li key={item.id}>
              <span className="gallery-queue-name">{item.name}</span>
              {item.state === 'uploading' || item.state === 'waiting' ? (
                <progress
                  max={1}
                  value={item.state === 'waiting' ? 0 : item.progress}
                  aria-label={`${item.name}: ${messages.uploading(Math.round(item.progress * 100))}`}
                />
              ) : null}
              {item.state === 'failed' && item.failure ? (
                <>
                  <span className="invite-error" role="alert">
                    {messages.uploadErrors[item.failure]}
                  </span>
                  <span className="gallery-queue-actions">
                    {item.failure !== 'too-large' && item.failure !== 'unsupported' ? (
                      <button
                        type="button"
                        className="invite-link"
                        onClick={() => void queue.retry(item.id)}
                      >
                        {messages.retry}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="invite-link"
                      onClick={() => queue.dismiss(item.id)}
                    >
                      {messages.remove}
                    </button>
                  </span>
                </>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      <p role="status" className="invite-sub">
        {notice}
      </p>

      {uploads.items.length > 0 ? (
        <>
          <h3>{messages.myPhotosTitle}</h3>
          <ul className="gallery-mine">
            {uploads.items.map((photo, index) => (
              <li key={photo.id}>
                <img
                  src={photo.thumbUrl}
                  width={photo.width}
                  height={photo.height}
                  loading="lazy"
                  alt={messages.myPhotoAlt(index + 1)}
                />
                <span className={`gallery-status gallery-status-${photo.status.toLowerCase()}`}>
                  {messages.statuses[photo.status]}
                </span>
                <button
                  type="button"
                  className="invite-link"
                  aria-label={messages.deletePhoto(index + 1)}
                  onClick={() => void remove(photo.id)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
