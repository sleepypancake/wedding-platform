import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deletePhotoMutation,
  listAlbumsOptions,
  listPhotosOptions,
  updatePhotoMutation,
} from '@wedding/api-client/react-query';
import type { Photo } from '@wedding/contracts';
import { useState } from 'react';
import { Link } from 'react-router';
import { apiClient } from '@/api';
import { ConfirmDialog } from '@/components/dialogs';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { QueryState } from '@/components/query-state';
import { errorMessage } from '@/lib/error-message';
import { PhotoCard } from '@/pages/wedding/photo-card';
import { useWedding } from '@/pages/wedding/wedding-context';

export function ModerationPage() {
  const { can } = useWedding();

  return can('gallery.manage') ? <Moderation /> : <p role="alert">Нет доступа</p>;
}

function Moderation() {
  const { wedding } = useWedding();
  const weddingId = wedding.id;
  const query = { status: 'PENDING' as const };
  const queue = useQuery(listPhotosOptions({ client: apiClient, path: { weddingId }, query }));
  const albums = useQuery(listAlbumsOptions({ client: apiClient, path: { weddingId } }));
  const queryClient = useQueryClient();
  const [toDelete, setToDelete] = useState<Photo | null>(null);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: listPhotosOptions({ client: apiClient, path: { weddingId }, query }).queryKey,
      }),
      // счётчики альбомов и списки фото внутри них меняются вместе с очередью
      queryClient.invalidateQueries({
        queryKey: listAlbumsOptions({ client: apiClient, path: { weddingId } }).queryKey,
      }),
      queryClient.invalidateQueries({
        predicate: (item) =>
          (item.queryKey[0] as { _id?: string } | undefined)?._id === 'listAlbumPhotos',
      }),
    ]);
  const update = useMutation({ ...updatePhotoMutation({ client: apiClient }), onSettled: refresh });
  const remove = useMutation({ ...deletePhotoMutation({ client: apiClient }), onSettled: refresh });
  const albumName = (id: string) => albums.data?.find((album) => album.id === id)?.name ?? '';

  return (
    <section aria-labelledby="queue-title" className="flex flex-col gap-4">
      <Link
        to={`/weddings/${weddingId}/gallery`}
        className="inline-flex min-h-11 w-fit items-center rounded-sm text-sm font-medium text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring"
      >
        ← Все альбомы
      </Link>
      <PageHeader
        as="h2"
        id="queue-title"
        title="Очередь проверки"
        description="Фото от гостей показываются на сайте только после вашего одобрения."
      />
      {update.isError && (
        <p role="alert" className="text-destructive">
          {errorMessage(update.error)}
        </p>
      )}
      <QueryState query={queue}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState title="Новых фото на проверке нет" />
          ) : (
            <>
              <p role="status">Ждут проверки: {list.length}</p>
              <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {list.map((photo, index) => (
                  <li key={photo.id} className="flex flex-col gap-1">
                    <span className="text-muted-foreground">
                      Альбом: {albumName(photo.albumId)}
                    </span>
                    <PhotoCard
                      photo={photo}
                      index={index + 1}
                      albums={null}
                      busy={update.isPending || remove.isPending}
                      downloadHref={`/api/weddings/${weddingId}/photos/${photo.id}/original`}
                      onDecide={(status) =>
                        update.mutate({ path: { weddingId, photoId: photo.id }, body: { status } })
                      }
                      onMove={() => undefined}
                      onDelete={() => setToDelete(photo)}
                    />
                  </li>
                ))}
              </ul>
            </>
          )
        }
      </QueryState>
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
