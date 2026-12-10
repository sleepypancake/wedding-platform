import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  createWebsitePreviewKeyMutation,
  getWebsiteOptions,
  publishWebsiteMutation,
  unpublishWebsiteMutation,
} from '@wedding/api-client/react-query';
import {
  findPublishIssues,
  type PublishIssue,
  type SiteSchema,
  type Website,
} from '@wedding/contracts';
import { useState, type ReactNode } from 'react';
import { apiClient } from '@/api';
import { ConfirmDialog } from '@/components/dialogs';
import { Ornament } from '@/components/ornament';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { errorMessage } from '@/lib/error-message';
import { issueText, publishStateText, sectionDraftOf } from '@/lib/site-content';

const SHOWN_ISSUES = 30;

// Строка публикации (ADR-05): состояние, предпросмотр в новой вкладке, публикация
export function PublishBar({
  weddingId,
  website,
  schema,
  canPublish,
  dirtyLabels,
  onGoTo,
}: {
  weddingId: string;
  website: Website;
  schema: SiteSchema;
  canPublish: boolean;
  // подписи разделов с несохранёнными правками
  dirtyLabels: string[];
  onGoTo: (issue: PublishIssue) => void;
}) {
  const [dialog, setDialog] = useState<'publish' | 'unpublish' | 'celebrate' | null>(null);
  const [previewError, setPreviewError] = useState('');
  const queryClient = useQueryClient();
  const queryKey = getWebsiteOptions({ client: apiClient, path: { weddingId } }).queryKey;
  const preview = useMutation(createWebsitePreviewKeyMutation({ client: apiClient }));
  const published = website.status === 'PUBLISHED';
  const upToDate = published && !website.hasUnpublishedChanges;

  const openPreview = () => {
    setPreviewError('');
    // вкладка открывается сразу по нажатию, иначе браузер её заблокирует
    const tab = window.open('', '_blank');
    preview.mutate(
      { path: { weddingId } },
      {
        onSuccess: (key) => {
          if (key.url && tab) {
            tab.opener = null;
            tab.location.href = key.url;
            return;
          }
          tab?.close();
          setPreviewError(
            key.url
              ? 'Браузер не дал открыть вкладку. Разрешите всплывающие окна для админки'
              : 'Адрес сайта не задан. Его задаёт администратор платформы',
          );
        },
        onError: (error) => {
          tab?.close();
          setPreviewError(errorMessage(error));
        },
      },
    );
  };

  return (
    <div className="sticky bottom-0 z-20 order-last -mx-4 flex flex-col gap-2 border-t border-border/70 bg-card/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:top-4 lg:bottom-auto lg:order-first lg:mx-0 lg:rounded-xl lg:border lg:shadow-card">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <StatusBadge tone={upToDate ? 'success' : published ? 'festive' : 'neutral'}>
          {publishStateText(website)}
        </StatusBadge>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="outline" disabled={preview.isPending} onClick={openPreview}>
            {preview.isPending ? 'Открываем…' : 'Предпросмотр'}
          </Button>
          {canPublish && published && (
            <Button variant="ghost" onClick={() => setDialog('unpublish')}>
              Снять с публикации
            </Button>
          )}
          {canPublish && (
            <Button
              disabled={upToDate && dirtyLabels.length === 0}
              onClick={() => setDialog('publish')}
            >
              {published ? 'Опубликовать изменения' : 'Опубликовать'}
            </Button>
          )}
        </div>
      </div>
      {dirtyLabels.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Предпросмотр и публикация берут сохранённое. Не сохранено: {dirtyLabels.join(', ')}
        </p>
      )}
      {previewError && (
        <p role="alert" className="text-sm text-destructive">
          {previewError}
        </p>
      )}
      {dialog === 'publish' && (
        <PublishDialog
          weddingId={weddingId}
          website={website}
          schema={schema}
          dirtyLabels={dirtyLabels}
          onClose={() => setDialog(null)}
          onGoTo={(issue) => {
            setDialog(null);
            onGoTo(issue);
          }}
          onPublished={(next, first) => {
            queryClient.setQueryData(queryKey, next);
            setDialog(first ? 'celebrate' : null);
          }}
        />
      )}
      {dialog === 'unpublish' && (
        <Unpublish
          weddingId={weddingId}
          onClose={() => setDialog(null)}
          onDone={(next) => {
            queryClient.setQueryData(queryKey, next);
            setDialog(null);
          }}
        />
      )}
      {dialog === 'celebrate' && (
        <Celebration siteUrl={website.siteUrl} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}

function PublishDialog({
  weddingId,
  website,
  schema,
  dirtyLabels,
  onClose,
  onGoTo,
  onPublished,
}: {
  weddingId: string;
  website: Website;
  schema: SiteSchema;
  dirtyLabels: string[];
  onClose: () => void;
  onGoTo: (issue: PublishIssue) => void;
  onPublished: (website: Website, first: boolean) => void;
}) {
  const publish = useMutation(publishWebsiteMutation({ client: apiClient }));
  // та же проверка, что у API (findPublishIssues), по сохранённому черновику
  const saved = Object.fromEntries(
    website.sections.map((section) => [section.key, sectionDraftOf(section)]),
  );
  const issues = findPublishIssues(schema, saved, website.languages);

  if (dirtyLabels.length > 0) {
    return (
      <InfoDialog title="Сначала сохраните изменения" onClose={onClose}>
        Публикуется сохранённое. Не сохранены разделы: {dirtyLabels.join(', ')}.
      </InfoDialog>
    );
  }

  if (issues.length > 0) {
    return (
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Осталось заполнить</DialogTitle>
            <DialogDescription>
              Без этого сайт не опубликовать. Нажмите на строку — откроется нужное поле.
            </DialogDescription>
          </DialogHeader>
          <ul className="flex flex-col gap-1">
            {issues.slice(0, SHOWN_ISSUES).map((issue, index) => (
              <li
                key={`${issue.section}-${issue.itemId ?? ''}-${issue.field ?? ''}-${issue.locale ?? ''}-${index}`}
              >
                <button
                  type="button"
                  onClick={() => onGoTo(issue)}
                  className="min-h-11 w-full rounded-md px-2 py-1.5 text-left text-sm underline-offset-4 outline-none hover:bg-secondary/60 hover:underline focus-visible:ring-3 focus-visible:ring-ring"
                >
                  {issueText(issue)}
                </button>
              </li>
            ))}
          </ul>
          {issues.length > SHOWN_ISSUES && (
            <p className="text-sm text-muted-foreground">И ещё {issues.length - SHOWN_ISSUES}</p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              Закрыть
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  const first = website.publicationCount === 0;
  return (
    <ConfirmDialog
      title={website.status === 'PUBLISHED' ? 'Опубликовать изменения?' : 'Опубликовать сайт?'}
      description={
        website.siteUrl
          ? `Гости увидят сайт по адресу ${website.siteUrl}. Обновление появится в течение минуты.`
          : 'Адрес сайта пока не задан: гости увидят сайт, когда администратор его подключит.'
      }
      pending={publish.isPending}
      error={
        publish.isError
          ? errorMessage(publish.error, {
              422: 'Не всё заполнено. Обновите страницу и проверьте разделы',
            })
          : undefined
      }
      confirmLabel="Опубликовать"
      onClose={onClose}
      onConfirm={() =>
        publish.mutate({ path: { weddingId } }, { onSuccess: (next) => onPublished(next, first) })
      }
    />
  );
}

function Unpublish({
  weddingId,
  onClose,
  onDone,
}: {
  weddingId: string;
  onClose: () => void;
  onDone: (website: Website) => void;
}) {
  const unpublish = useMutation(unpublishWebsiteMutation({ client: apiClient }));
  return (
    <ConfirmDialog
      title="Снять сайт с публикации?"
      description="Гости увидят «Сайт скоро откроется». Тексты останутся, сайт можно опубликовать снова."
      pending={unpublish.isPending}
      error={unpublish.isError ? errorMessage(unpublish.error) : undefined}
      confirmLabel="Снять с публикации"
      destructive
      onClose={onClose}
      onConfirm={() => unpublish.mutate({ path: { weddingId } }, { onSuccess: onDone })}
    />
  );
}

function InfoDialog({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{children}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button onClick={onClose}>Понятно</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// лепестки: место, задержка и поворот — по кругу, без случайностей (одинаково в тестах)
const PETALS = Array.from({ length: 14 }, (_, index) => ({
  left: `${(index * 37) % 100}%`,
  delay: `${(index % 7) * 0.12}s`,
  rotate: `${(index * 53) % 360}deg`,
}));

// Праздничный момент после первой публикации (ADR-05): лепестки на 1–2 с и ссылка на сайт;
// при prefers-reduced-motion анимации нет (index.css)
function Celebration({ siteUrl, onClose }: { siteUrl: string | null; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="overflow-hidden text-center">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          {PETALS.map((petal, index) => (
            <span
              key={index}
              className="petal absolute -top-4 block size-3 rounded-[60%_0] bg-ornament/70"
              style={{ left: petal.left, animationDelay: petal.delay, rotate: petal.rotate }}
            />
          ))}
        </div>
        <DialogHeader className="items-center">
          <DialogTitle className="text-2xl">Сайт открыт для гостей</DialogTitle>
          <Ornament />
          <DialogDescription>
            Поздравляем! Приглашение опубликовано
            {siteUrl ? ' — можно делиться ссылкой.' : '. Ссылку на сайт даст администратор.'}
          </DialogDescription>
        </DialogHeader>
        {siteUrl && (
          <a
            href={siteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mx-auto font-medium break-all text-primary underline underline-offset-4"
          >
            {siteUrl}
          </a>
        )}
        <DialogFooter>
          <Button onClick={onClose}>Готово</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
