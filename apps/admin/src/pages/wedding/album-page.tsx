import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deletePhotoMutation,
  listAlbumPhotosOptions,
  listAlbumsOptions,
  getWeddingModuleOptions,
  updatePhotoMutation,
} from '@wedding/api-client/react-query';
import type { Photo } from '@wedding/contracts';
import { createUploadQueue, type UploadItem } from '@wedding/site-kit';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { apiClient } from '@/api';
import { ConfirmDialog } from '@/components/dialogs';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { QueryState } from '@/components/query-state';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/error-message';
import { UPLOAD_ERRORS, uploadAlbumPhoto } from '@/lib/gallery';
import { PhotoCard } from '@/pages/wedding/photo-card';
import { useWedding } from '@/pages/wedding/wedding-context';

export function AlbumPage() {
  const { can } = useWedding();

  return can('gallery.manage') ? <Album /> : <p role="alert">Нет доступа</p>;
}

function Album() {
  const { wedding } = useWedding();
  const weddingId = wedding.id;
  const { albumId = '' } = useParams();
  const albums = useQuery(listAlbumsOptions({ client: apiClient, path: { weddingId } }));
  const photos = useQuery(
    listAlbumPhotosOptions({ client: apiClient, path: { weddingId, albumId } }),
  );
  const gallery = useQuery(
    getWeddingModuleOptions({ client: apiClient, path: { weddingId, moduleKey: 'GALLERY' } }),
  );
  const queryClient = useQueryClient();
  const [toDelete, setToDelete] = useState<Photo | null>(null);

  const refresh = useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: listAlbumPhotosOptions({ client: apiClient, path: { weddingId, albumId } })
            .queryKey,
        }),
        queryClient.invalidateQueries({
          queryKey: listAlbumsOptions({ client: apiClient, path: { weddingId } }).queryKey,
        }),
      ]),
    [queryClient, weddingId, albumId],
  );
  const update = useMutation({ ...updatePhotoMutation({ client: apiClient }), onSettled: refresh });
  const remove = useMutation({ ...deletePhotoMutation({ client: apiClient }), onSettled: refresh });

  const album = albums.data?.find(({ id }) => id === albumId);
  const others = albums.data?.filter(({ id }) => id !== albumId) ?? [];
  const download = (photo: Photo) => `/api/weddings/${weddingId}/photos/${photo.id}/original`;

  return (
    <section aria-labelledby="album-title" className="flex flex-col gap-4">
      <Link
        to={`/weddings/${weddingId}/gallery`}
        className="inline-flex min-h-11 w-fit items-center rounded-sm text-sm font-medium text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring"
      >
        ← Все альбомы
      </Link>
      <QueryState query={albums}>
        {(list) =>
          list.some(({ id }) => id === albumId) ? (
            <PageHeader as="h2" id="album-title" title={album?.name} />
          ) : (
            <p role="alert">Альбом не найден</p>
          )
        }
      </QueryState>
      {album && (
        <>
          {gallery.data && !gallery.data.enabled && (
            <p role="note" className="text-muted-foreground">
              Галерея выключена, загрузка недоступна. Включает администратор платформы.
            </p>
          )}
          <Uploader
            weddingId={weddingId}
            albumId={albumId}
            disabled={gallery.data ? !gallery.data.enabled : false}
            onUploaded={refresh}
          />
          {update.isError && (
            <p role="alert" className="text-destructive">
              {errorMessage(update.error, { 400: 'Не получилось перенести фото' })}
            </p>
          )}
          <QueryState query={photos}>
            {(list) =>
              list.length === 0 ? (
                <EmptyState title="В этом альбоме пока нет фото" />
              ) : (
                <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {list.map((photo, index) => (
                    <li key={photo.id}>
                      <PhotoCard
                        photo={photo}
                        index={index + 1}
                        albums={others}
                        busy={update.isPending || remove.isPending}
                        downloadHref={download(photo)}
                        onDecide={(status) =>
                          update.mutate({
                            path: { weddingId, photoId: photo.id },
                            body: { status },
                          })
                        }
                        onMove={(target) =>
                          update.mutate({
                            path: { weddingId, photoId: photo.id },
                            body: { albumId: target },
                          })
                        }
                        onDelete={() => setToDelete(photo)}
                      />
                    </li>
                  ))}
                </ul>
              )
            }
          </QueryState>
        </>
      )}
      {toDelete && (
        <ConfirmDialog
          title="Удалить фото?"
          description="Фото и все его файлы будут удалены. Вернуть их будет нельзя."
          confirmLabel="Удалить"
          destructive
          pending={remove.isPending}
          error={remove.isError ? errorMessage(remove.error) : ''}
          onClose={() => {
            setToDelete(null);
            remove.reset();
          }}
          onConfirm={() =>
            remove.mutate(
              { path: { weddingId, photoId: toDelete.id } },
              { onSuccess: () => setToDelete(null) },
            )
          }
        />
      )}
    </section>
  );
}

// Загрузка нескольких фото: файлы уходят по одному, у каждого свой прогресс и своя ошибка,
// неудавшийся файл можно отправить снова (ADR-02)
function Uploader({
  weddingId,
  albumId,
  disabled,
  onUploaded,
}: {
  weddingId: string;
  albumId: string;
  disabled: boolean;
  onUploaded: () => unknown;
}) {
  const [items, setItems] = useState<readonly UploadItem<Photo>[]>([]);
  const [uploaded, setUploaded] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const queue = useMemo(
    () =>
      createUploadQueue<Photo>({
        send: async (file, onProgress) => {
          const result = await uploadAlbumPhoto(weddingId, albumId, file, onProgress);
          if (result.kind === 'ok') {
            // готовый файл уходит из списка, остаётся счётчик; список фото обновляется
            setUploaded((count) => count + 1);
            void onUploaded();
          }
          return result;
        },
        onChange: setItems,
      }),
    [weddingId, albumId, onUploaded],
  );
  const visible = items.filter((item) => item.state !== 'done');

  const working = visible.some((item) => item.state === 'uploading' || item.state === 'waiting');

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-dashed border-border bg-card/70 p-4">
      <label htmlFor="album-upload" className="font-medium">
        Загрузить фото
      </label>
      <input
        ref={inputRef}
        id="album-upload"
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp"
        disabled={disabled}
        aria-describedby="album-upload-hint"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          if (files.length > 0) void queue.add(files);
        }}
      />
      <p id="album-upload-hint" className="text-xs text-muted-foreground">
        JPEG, PNG или WebP, до 20 МБ каждое. Можно выбрать сразу несколько.
      </p>
      <p role="status" aria-live="polite">
        {working ? 'Загружаем…' : uploaded > 0 ? `Загружено фото: ${uploaded}` : ''}
      </p>
      {visible.length > 0 && (
        <ul className="flex flex-col gap-2" aria-busy={working}>
          {visible.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 break-all">{item.name}</span>
              {(item.state === 'uploading' || item.state === 'waiting') && (
                <progress
                  max={1}
                  value={item.state === 'waiting' ? 0 : item.progress}
                  aria-label={`${item.name}: ${Math.round(item.progress * 100)}%`}
                  className="w-32"
                />
              )}
              {item.state === 'failed' && item.failure && (
                <>
                  <span role="alert" className="text-destructive">
                    {UPLOAD_ERRORS[item.failure]}
                  </span>
                  {item.failure !== 'too-large' && item.failure !== 'unsupported' && (
                    <Button size="sm" variant="outline" onClick={() => void queue.retry(item.id)}>
                      Повторить
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => queue.dismiss(item.id)}>
                    Убрать
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
