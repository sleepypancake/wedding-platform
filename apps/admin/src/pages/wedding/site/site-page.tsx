import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createWebsiteMutation, getWebsiteOptions } from '@wedding/api-client/react-query';
import { FRONTEND_KEYS, siteSchemaOf, type FrontendKey } from '@wedding/contracts';
import { useState } from 'react';
import { ApiError, apiClient } from '@/api';
import { EmptyState } from '@/components/empty-state';
import { NativeSelectField } from '@/components/fields';
import { PageHeader } from '@/components/page-header';
import { QueryState } from '@/components/query-state';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/error-message';
import { useWedding } from '@/pages/wedding/wedding-context';
import { SiteAddresses } from './site-addresses';
import { SiteEditor } from './site-editor';

// Раздел «Сайт» (ADR-05 плана site-content): наполнение сайта свадьбы по схеме его дизайна
export function SitePage() {
  const { can } = useWedding();
  return can('content.edit') ? <Site /> : <p role="alert">Нет доступа</p>;
}

function Site() {
  const { wedding, can } = useWedding();
  const website = useQuery({
    ...getWebsiteOptions({ client: apiClient, path: { weddingId: wedding.id } }),
    // «сайта нет» — ответ, а не сбой: повторять запрос незачем
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
  });
  const notConnected = website.error instanceof ApiError && website.error.status === 404;

  return (
    <section aria-labelledby="site-title" className="flex flex-col gap-5">
      <PageHeader
        as="h2"
        id="site-title"
        title="Сайт"
        description="Тексты, программа дня и фото для сайта-приглашения"
      />
      {notConnected ? (
        can('wedding.manage') ? (
          <CreateSite weddingId={wedding.id} />
        ) : (
          <EmptyState title="Сайт ещё не подключён" hint="Его подключает администратор платформы" />
        )
      ) : (
        <QueryState query={website}>
          {(data) => {
            const schema = siteSchemaOf(data.frontendKey);
            if (!schema) {
              return (
                <p role="alert">Дизайн сайта «{data.frontendKey}» неизвестен этой версии админки</p>
              );
            }
            return (
              <>
                <SiteEditor website={data} schema={schema} />
                <SiteAddresses />
              </>
            );
          }}
        </QueryState>
      )}
    </section>
  );
}

function CreateSite({ weddingId }: { weddingId: string }) {
  const queryClient = useQueryClient();
  const [frontendKey, setFrontendKey] = useState<FrontendKey>(FRONTEND_KEYS[0]);
  const create = useMutation({
    ...createWebsiteMutation({ client: apiClient }),
    onSuccess: (website) =>
      queryClient.setQueryData(
        getWebsiteOptions({ client: apiClient, path: { weddingId } }).queryKey,
        website,
      ),
  });

  return (
    <EmptyState
      title="Сайта пока нет"
      hint="Выберите дизайн: пара заполнит тексты, а вы опубликуете сайт, когда всё будет готово"
      action={
        <form
          className="flex w-full max-w-xs flex-col items-stretch gap-3 text-left"
          onSubmit={(event) => {
            event.preventDefault();
            create.mutate({ path: { weddingId }, body: { frontendKey } });
          }}
        >
          <NativeSelectField
            label="Дизайн сайта"
            value={frontendKey}
            onChange={(event) => setFrontendKey(event.target.value as FrontendKey)}
          >
            {FRONTEND_KEYS.map((key) => (
              <option key={key} value={key}>
                {siteSchemaOf(key)?.label ?? key}
              </option>
            ))}
          </NativeSelectField>
          {create.isError && (
            <p role="alert" className="text-destructive">
              {errorMessage(create.error, { 409: 'Сайт у свадьбы уже есть. Обновите страницу' })}
            </p>
          )}
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? 'Создаём…' : 'Создать сайт'}
          </Button>
        </form>
      }
    />
  );
}
