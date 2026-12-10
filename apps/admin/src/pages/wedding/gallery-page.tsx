import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createAlbumMutation,
  deleteAlbumMutation,
  getWeddingModuleOptions,
  listAlbumsOptions,
  reorderAlbumsMutation,
  updateAlbumMutation,
  updateWeddingModuleMutation,
} from '@wedding/api-client/react-query';
import {
  ALBUM_NAME_MAX_LENGTH,
  ALBUM_PASSWORD_MAX_LENGTH,
  ALBUM_PASSWORD_MIN_LENGTH,
  createAlbumRequestSchema,
  type Album,
  type GalleryVisibility,
} from '@wedding/contracts';
import { useState } from 'react';
import { Link } from 'react-router';
import { apiClient } from '@/api';
import { ConfirmDialog, FormDialog } from '@/components/dialogs';
import { NativeSelectField, TextField } from '@/components/fields';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { QueryState } from '@/components/query-state';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { errorMessage } from '@/lib/error-message';
import { VISIBILITY_ITEMS, VISIBILITY_NAMES } from '@/lib/gallery';
import { formValues, useValidation } from '@/lib/use-validation';
import { useWedding } from '@/pages/wedding/wedding-context';

export function GalleryPage() {
  const { can } = useWedding();

  return can('gallery.manage') ? <Gallery /> : <p role="alert">Нет доступа</p>;
}

type Dialog = { kind: 'create' } | { kind: 'edit' | 'delete'; album: Album };

const ERRORS = {
  400: 'Проверьте поля: у закрытого или скрытого альбома пароля быть не может',
  409: 'Достигнут предел альбомов',
};

function Gallery() {
  const { wedding, can } = useWedding();
  const weddingId = wedding.id;
  const albums = useQuery(listAlbumsOptions({ client: apiClient, path: { weddingId } }));
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<Dialog | null>(null);

  const options = {
    // и после неудачи: список мог изменить кто-то другой
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: listAlbumsOptions({ client: apiClient, path: { weddingId } }).queryKey,
      }),
  };
  const create = useMutation({ ...createAlbumMutation({ client: apiClient }), ...options });
  const update = useMutation({ ...updateAlbumMutation({ client: apiClient }), ...options });
  const remove = useMutation({ ...deleteAlbumMutation({ client: apiClient }), ...options });
  const reorder = useMutation({ ...reorderAlbumsMutation({ client: apiClient }), ...options });
  const busy = reorder.isPending || remove.isPending;

  const close = () => {
    setDialog(null);
    create.reset();
    update.reset();
    remove.reset();
  };

  return (
    <section aria-labelledby="gallery-title" className="flex flex-col gap-4">
      <PageHeader
        as="h2"
        id="gallery-title"
        title="Фото"
        actions={
          albums.data && (
            <Button onClick={() => setDialog({ kind: 'create' })}>Создать альбом</Button>
          )
        }
      />
      {reorder.isError && (
        <p role="alert" className="text-destructive">
          {errorMessage(reorder.error, ERRORS)}
        </p>
      )}
      <QueryState query={albums}>
        {(list) => {
          const pending = list.reduce((sum, album) => sum + album.pendingCount, 0);
          const move = (index: number, step: -1 | 1) => {
            const ids = list.map(({ id }) => id);
            const [moved] = ids.splice(index, 1);
            ids.splice(index + step, 0, moved!);
            reorder.mutate({ path: { weddingId }, body: { albumIds: ids } });
          };

          return (
            <>
              <Link
                to="queue"
                className="inline-flex min-h-11 w-fit items-center gap-2 rounded-lg border border-input/70 bg-card px-4 font-medium outline-none hover:bg-secondary/60 focus-visible:ring-3 focus-visible:ring-ring"
              >
                Очередь проверки
                <span
                  aria-label={`ждут проверки: ${pending}`}
                  className={
                    pending > 0
                      ? 'rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground'
                      : 'text-muted-foreground'
                  }
                >
                  {pending}
                </span>
              </Link>
              <Modules weddingId={weddingId} albums={list} canToggle={can('wedding.manage')} />
              {list.length === 0 ? (
                <EmptyState title="Альбомов пока нет" />
              ) : (
                <ol className="flex flex-col gap-4">
                  {list.map((album, index) => (
                    <li key={album.id}>
                      <Card>
                        <CardHeader>
                          <h3 className="text-xl font-semibold break-words">
                            <Link
                              to={`albums/${album.id}`}
                              className="rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
                            >
                              {album.name}
                            </Link>
                          </h3>
                          <p className="text-muted-foreground">
                            {VISIBILITY_NAMES[album.visibility]}
                            {album.hasPassword ? ' · с паролем' : ''} · фото: {album.photoCount}
                            {album.pendingCount > 0
                              ? ` · ждут проверки: ${album.pendingCount}`
                              : ''}
                          </p>
                        </CardHeader>
                        <CardContent className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy || index === 0}
                            aria-label={`Выше: ${album.name}`}
                            onClick={() => move(index, -1)}
                          >
                            Выше
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy || index === list.length - 1}
                            aria-label={`Ниже: ${album.name}`}
                            onClick={() => move(index, 1)}
                          >
                            Ниже
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            aria-label={`Изменить: ${album.name}`}
                            onClick={() => setDialog({ kind: 'edit', album })}
                          >
                            Изменить
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            aria-label={`Удалить: ${album.name}`}
                            onClick={() => setDialog({ kind: 'delete', album })}
                          >
                            Удалить
                          </Button>
                        </CardContent>
                      </Card>
                    </li>
                  ))}
                </ol>
              )}
            </>
          );
        }}
      </QueryState>
      {dialog?.kind === 'create' && (
        <AlbumForm
          pending={create.isPending}
          error={create.isError ? errorMessage(create.error, ERRORS) : ''}
          onClose={close}
          onSubmit={(body) => create.mutate({ path: { weddingId }, body }, { onSuccess: close })}
        />
      )}
      {dialog?.kind === 'edit' && (
        <AlbumForm
          album={dialog.album}
          pending={update.isPending}
          error={update.isError ? errorMessage(update.error, ERRORS) : ''}
          onClose={close}
          onSubmit={(body) =>
            update.mutate(
              { path: { weddingId, albumId: dialog.album.id }, body },
              { onSuccess: close },
            )
          }
        />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          title="Удалить альбом?"
          description={`Альбом «${dialog.album.name}» будет удалён вместе со всеми фото (${dialog.album.photoCount + dialog.album.pendingCount}). Вернуть их будет нельзя.`}
          confirmLabel="Удалить"
          destructive
          pending={remove.isPending}
          error={remove.isError ? errorMessage(remove.error) : ''}
          onClose={close}
          onConfirm={() =>
            remove.mutate({ path: { weddingId, albumId: dialog.album.id } }, { onSuccess: close })
          }
        />
      )}
    </section>
  );
}

// Включение модулей — дело администратора платформы; пара выбирает альбом для фото гостей (ADR-04)
function Modules({
  weddingId,
  albums,
  canToggle,
}: {
  weddingId: string;
  albums: Album[];
  canToggle: boolean;
}) {
  const gallery = useQuery(
    getWeddingModuleOptions({ client: apiClient, path: { weddingId, moduleKey: 'GALLERY' } }),
  );
  const guests = useQuery(
    getWeddingModuleOptions({ client: apiClient, path: { weddingId, moduleKey: 'GUEST_UPLOADS' } }),
  );
  const queryClient = useQueryClient();
  const save = useMutation({
    ...updateWeddingModuleMutation({ client: apiClient }),
    // и после неудачи: настройки мог изменить кто-то другой
    onSettled: () =>
      Promise.all(
        (['GALLERY', 'GUEST_UPLOADS'] as const).map((moduleKey) =>
          queryClient.invalidateQueries({
            queryKey: getWeddingModuleOptions({
              client: apiClient,
              path: { weddingId, moduleKey },
            }).queryKey,
          }),
        ),
      ),
  });

  return (
    <Card size="sm">
      <CardHeader>
        <h3 className="text-lg font-semibold">Что включено</h3>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <QueryState query={gallery}>
          {(module) => (
            <ModuleRow
              title="Галерея"
              enabled={module.enabled}
              canToggle={canToggle}
              pending={save.isPending}
              onToggle={() =>
                save.mutate({
                  path: { weddingId, moduleKey: 'GALLERY' },
                  body: { enabled: !module.enabled },
                })
              }
            />
          )}
        </QueryState>
        <QueryState query={guests}>
          {(module) => (
            <>
              <ModuleRow
                title="Фото от гостей"
                enabled={module.enabled}
                canToggle={canToggle}
                pending={save.isPending}
                onToggle={() =>
                  save.mutate({
                    path: { weddingId, moduleKey: 'GUEST_UPLOADS' },
                    body: { enabled: !module.enabled },
                  })
                }
              />
              <NativeSelectField
                label="Альбом для фото от гостей"
                hint="Загруженные гостями фото попадают сюда на проверку."
                value={module.config.albumId ?? ''}
                disabled={save.isPending}
                onChange={(event) =>
                  save.mutate({
                    path: { weddingId, moduleKey: 'GUEST_UPLOADS' },
                    body: { config: { albumId: event.target.value || null } },
                  })
                }
              >
                <option value="">Не выбран</option>
                {albums.map((album) => (
                  <option key={album.id} value={album.id}>
                    {album.name}
                  </option>
                ))}
              </NativeSelectField>
            </>
          )}
        </QueryState>
        {save.isError && (
          <p role="alert" className="text-destructive">
            {errorMessage(save.error, { 400: 'Такого альбома нет в этой свадьбе' })}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function ModuleRow({
  title,
  enabled,
  canToggle,
  pending,
  onToggle,
}: {
  title: string;
  enabled: boolean;
  canToggle: boolean;
  pending: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span>
        {title}: <strong>{enabled ? 'включено' : 'выключено'}</strong>
      </span>
      {canToggle ? (
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          aria-label={`${enabled ? 'Выключить' : 'Включить'}: ${title}`}
          onClick={onToggle}
        >
          {enabled ? 'Выключить' : 'Включить'}
        </Button>
      ) : (
        <span className="text-muted-foreground">Включает администратор платформы</span>
      )}
    </div>
  );
}

function AlbumForm({
  album,
  pending,
  error,
  onClose,
  onSubmit,
}: {
  album?: Album;
  pending: boolean;
  error: string;
  onClose: () => void;
  onSubmit: (body: {
    name: string;
    visibility: GalleryVisibility;
    password?: string | null;
  }) => void;
}) {
  const { error: fieldError, validate } = useValidation({
    name: `Название: от 1 до ${ALBUM_NAME_MAX_LENGTH} символов`,
    password: `Пароль: от ${ALBUM_PASSWORD_MIN_LENGTH} до ${ALBUM_PASSWORD_MAX_LENGTH} символов`,
  });
  const [visibility, setVisibility] = useState<GalleryVisibility>(album?.visibility ?? 'PUBLIC');

  return (
    <FormDialog
      title={album ? 'Изменить альбом' : 'Новый альбом'}
      pending={pending}
      error={error}
      submitLabel="Сохранить"
      onClose={onClose}
      onSubmit={(form) => {
        const values = formValues(form);
        const password = values.password ?? '';
        const removePassword = values.removePassword === 'on';
        const body = validate(form, createAlbumRequestSchema, {
          name: values.name,
          visibility,
          ...(password !== '' ? { password } : {}),
        });
        if (!body) return;
        onSubmit({
          name: body.name,
          visibility,
          ...(password !== ''
            ? { password }
            : removePassword || visibility !== 'PUBLIC'
              ? { password: null }
              : {}),
        });
      }}
    >
      <TextField
        label="Название"
        name="name"
        defaultValue={album?.name ?? ''}
        maxLength={ALBUM_NAME_MAX_LENGTH}
        error={fieldError('name')}
        autoComplete="off"
      />
      <NativeSelectField
        label="Кто видит альбом"
        name="visibility"
        value={visibility}
        hint={
          visibility !== 'PUBLIC' && album?.hasPassword
            ? 'Пароль у такого альбома не бывает: при сохранении он будет снят.'
            : undefined
        }
        onChange={(event) => setVisibility(event.target.value as GalleryVisibility)}
      >
        {VISIBILITY_ITEMS.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </NativeSelectField>
      {visibility === 'PUBLIC' && (
        <>
          <TextField
            label={album?.hasPassword ? 'Новый пароль' : 'Пароль (необязательно)'}
            name="password"
            type="password"
            autoComplete="new-password"
            maxLength={ALBUM_PASSWORD_MAX_LENGTH}
            hint={
              album?.hasPassword
                ? 'Оставьте пустым, чтобы пароль не менялся.'
                : 'Гости смогут открыть альбом, зная пароль.'
            }
            error={fieldError('password')}
          />
          {album?.hasPassword && (
            <label className="flex items-center gap-2">
              <input type="checkbox" name="removePassword" className="size-4 accent-primary" />
              Убрать пароль
            </label>
          )}
        </>
      )}
    </FormDialog>
  );
}
