import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getWeddingOptions,
  updateWeddingManagementMutation,
  updateWeddingMutation,
} from '@wedding/api-client/react-query';
import {
  updateWeddingManagementRequestSchema,
  updateWeddingRequestSchema,
  type UpdateWeddingManagementRequest,
  type Wedding,
  type WeddingStatus,
} from '@wedding/contracts';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { apiClient } from '@/api';
import { ConfirmDialog } from '@/components/dialogs';
import { TextField } from '@/components/fields';
import { PageHeader } from '@/components/page-header';
import { QueryState } from '@/components/query-state';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { errorMessage } from '@/lib/error-message';
import { formatDateTime, instantToWallTime, wallTimeToInstant } from '@/lib/event-date';
import { formatLanguages } from '@/lib/languages';
import { STATUS_NAMES } from '@/lib/labels';
import { WEDDING_STATUS_TONES } from '@/lib/status-tones';
import { formValues, useValidation } from '@/lib/use-validation';
import { EventDateFields, readEventDate } from '@/pages/event-date-fields';
import { SiteLanguages } from '@/pages/wedding/site-languages';
import { useWedding } from '@/pages/wedding/wedding-context';
import { sessionQuery } from '@/session';

export function SettingsPage() {
  const { wedding, can } = useWedding();
  const query = useQuery(getWeddingOptions({ client: apiClient, path: { weddingId: wedding.id } }));

  return (
    <QueryState query={query}>
      {(data) => (
        <>
          <PageHeader as="h2" title="Настройки свадьбы" />
          <Card>
            <CardHeader className="gap-1.5 text-muted-foreground">
              <p>
                {data.eventDate
                  ? `${formatDateTime(data.eventDate, data.timezone)} (${data.timezone})`
                  : 'Дата не назначена'}
              </p>
              <p>
                Срок ответа гостей:{' '}
                {data.rsvpDeadline
                  ? formatDateTime(data.rsvpDeadline, data.timezone)
                  : 'не ограничен'}
              </p>
              <p className="break-words">Адрес сайта: {data.siteUrl ?? 'не задан'}</p>
              <p>Языки сайта: {formatLanguages(data.languages)}</p>
            </CardHeader>
            {can('settings.edit') && (
              <CardContent className="border-t border-border/60 pt-5">
                <SettingsForm key={data.id} wedding={data} />
              </CardContent>
            )}
          </Card>
          {can('settings.edit') && <SiteLanguages wedding={data} />}
          {can('wedding.manage') && <Management wedding={data} />}
        </>
      )}
    </QueryState>
  );
}

// после изменения обновляются и свадьба, и список в шапке сессии
function useSaved(weddingId: string) {
  const queryClient = useQueryClient();
  const { queryKey } = getWeddingOptions({ client: apiClient, path: { weddingId } });

  return async (wedding: Wedding) => {
    queryClient.setQueryData(queryKey, wedding);
    await queryClient.invalidateQueries({ queryKey: sessionQuery.queryKey });
  };
}

const MESSAGES = {
  name: 'Введите название, не длиннее 200 символов',
  eventDate: 'Проверьте дату',
  timezone: 'Выберите часовой пояс',
  rsvpDeadline: 'Проверьте срок ответа',
};

function SettingsForm({ wedding }: { wedding: Wedding }) {
  const saved = useSaved(wedding.id);
  const validation = useValidation(MESSAGES);
  const update = useMutation({
    ...updateWeddingMutation({ client: apiClient }),
    onSuccess: saved,
  });
  // поля не перезаполняются, когда данные перечитаны: отправляется только то, что
  // изменили здесь, иначе сохранение откатило бы чужую правку
  const [loaded] = useState(wedding);
  const [baseline, setBaseline] = useState(() => ({
    name: wedding.name,
    eventDate: wedding.eventDate ? instantToWallTime(wedding.eventDate, wedding.timezone) : '',
    timezone: wedding.timezone,
    rsvpDeadline: wedding.rsvpDeadline
      ? instantToWallTime(wedding.rsvpDeadline, wedding.timezone)
      : '',
  }));

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const date = readEventDate(form);
    if (date.eventDate === undefined) return validation.fail(form, ['eventDate']);

    const input = form.elements.namedItem('eventDate') as HTMLInputElement;
    const deadlineInput = form.elements.namedItem('rsvpDeadline') as HTMLInputElement;
    const deadline = deadlineInput.value
      ? wallTimeToInstant(deadlineInput.value, date.timezone)
      : null;
    // недописанная или несуществующая дата — ошибка, а не «срока нет»
    if (deadlineInput.validity.badInput || (deadlineInput.value && deadline === null)) {
      return validation.fail(form, ['rsvpDeadline']);
    }
    const typed = {
      name: formValues(form).name ?? '',
      eventDate: input.value,
      timezone: date.timezone,
      rsvpDeadline: deadlineInput.value,
    };
    // не тронутая дата не пересылается и потому, что перевод туда и обратно мог бы её сдвинуть
    const dateChanged =
      typed.eventDate !== baseline.eventDate || typed.timezone !== baseline.timezone;
    const body = validation.validate(form, updateWeddingRequestSchema, {
      ...(typed.name !== baseline.name ? { name: typed.name } : {}),
      ...(dateChanged ? date : {}),
      ...(typed.rsvpDeadline !== baseline.rsvpDeadline ? { rsvpDeadline: deadline } : {}),
    });
    if (!body) return;
    update.mutate(
      { path: { weddingId: wedding.id }, body },
      { onSuccess: () => setBaseline(typed) },
    );
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <TextField
        name="name"
        label="Название"
        required
        defaultValue={loaded.name}
        error={validation.error('name')}
      />
      <EventDateFields
        eventDate={loaded.eventDate}
        timezone={loaded.timezone}
        error={validation.error('eventDate')}
      />
      <TextField
        type="datetime-local"
        name="rsvpDeadline"
        label="Срок ответа гостей"
        defaultValue={
          loaded.rsvpDeadline ? instantToWallTime(loaded.rsvpDeadline, loaded.timezone) : ''
        }
        hint="По местному времени свадьбы. После этого момента гости не смогут менять ответ. Если не заполнить, срока нет"
        error={validation.error('rsvpDeadline')}
      />
      {update.isError && (
        <p role="alert" className="text-destructive">
          {errorMessage(update.error)}
        </p>
      )}
      {update.isSuccess && <p role="status">Сохранено</p>}
      <Button type="submit" className="self-start" disabled={update.isPending}>
        {update.isPending ? 'Сохраняем…' : 'Сохранить'}
      </Button>
    </form>
  );
}

const STATUS_ACTIONS: Record<WeddingStatus, { status: WeddingStatus; label: string }[]> = {
  DRAFT: [
    { status: 'ACTIVE', label: 'Сделать активной' },
    { status: 'ARCHIVED', label: 'В архив' },
  ],
  ACTIVE: [
    { status: 'DRAFT', label: 'Вернуть в черновик' },
    { status: 'ARCHIVED', label: 'В архив' },
  ],
  ARCHIVED: [{ status: 'DRAFT', label: 'Вернуть из архива' }],
};

// Адрес (slug), адрес сайта без сайта на платформе и статус — только администратору платформы
function Management({ wedding }: { wedding: Wedding }) {
  const saved = useSaved(wedding.id);
  const validation = useValidation({
    slug: 'Латинские буквы в нижнем регистре, цифры и дефисы, до 63 символов',
    siteUrl: 'Нужен адрес вида https://example.test без пути',
  });
  const [archiving, setArchiving] = useState(false);
  const update = useMutation({
    ...updateWeddingManagementMutation({ client: apiClient }),
    onSuccess: async (data) => {
      setArchiving(false);
      await saved(data);
    },
  });
  const error = update.isError
    ? errorMessage(update.error, {
        // 409 на адрес сайта — сайт уже создан (возможно, только что); иначе — занят slug
        409:
          update.variables?.body?.siteUrl !== undefined
            ? 'У свадьбы есть сайт: адреса меняются в разделе «Сайт»'
            : 'Такой адрес уже занят',
      })
    : '';
  const change = (body: UpdateWeddingManagementRequest) =>
    update.mutate({ path: { weddingId: wedding.id }, body });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = validation.validate(event.currentTarget, updateWeddingManagementRequestSchema, {
      slug: formValues(event.currentTarget).slug,
    });
    if (body) change(body);
  };

  const submitSite = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    const body = validation.validate(event.currentTarget, updateWeddingManagementRequestSchema, {
      siteUrl: values.siteUrl?.trim() || null,
    });
    if (body) change(body);
  };

  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-xl font-semibold">Управление</h2>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <form noValidate onSubmit={submit} className="flex flex-col gap-2">
          <TextField
            key={wedding.slug}
            name="slug"
            label="Адрес (slug)"
            required
            autoCapitalize="none"
            spellCheck={false}
            defaultValue={wedding.slug}
            hint="От адреса зависят ссылки на сайт свадьбы"
            error={validation.error('slug')}
          />
          <Button
            type="submit"
            variant="outline"
            className="self-start"
            disabled={update.isPending}
          >
            Изменить адрес
          </Button>
        </form>
        {wedding.siteFrontendKey ? (
          // у свадьбы с сайтом адреса живут в разделе «Сайт» (ADR-01 плана site-domains)
          <p>
            Адрес сайта: <span className="break-all">{wedding.siteUrl ?? 'не задан'}</span>. Адреса
            меняются в разделе{' '}
            <Link
              to={`/weddings/${wedding.id}/site`}
              className="text-primary underline underline-offset-4"
            >
              «Сайт», блок «Адреса»
            </Link>
            .
          </p>
        ) : (
          <form noValidate onSubmit={submitSite} className="flex flex-col gap-2">
            <TextField
              key={`site-${wedding.siteUrl}`}
              name="siteUrl"
              label="Адрес сайта"
              type="url"
              autoCapitalize="none"
              spellCheck={false}
              defaultValue={wedding.siteUrl ?? ''}
              hint="Для сайта вне платформы (демо). Без пути, например https://example.test. В ссылки приглашений попадает именно он"
              error={validation.error('siteUrl')}
            />
            <Button
              type="submit"
              variant="outline"
              className="self-start"
              disabled={update.isPending}
            >
              Сохранить адрес сайта
            </Button>
          </form>
        )}
        <div className="flex flex-col gap-2">
          <p className="flex items-center gap-2">
            Статус:{' '}
            <StatusBadge tone={WEDDING_STATUS_TONES[wedding.status]}>
              {STATUS_NAMES[wedding.status]}
            </StatusBadge>
          </p>
          <div className="flex flex-wrap gap-2">
            {STATUS_ACTIONS[wedding.status].map(({ status, label }) => (
              <Button
                key={status}
                variant={status === 'ARCHIVED' ? 'destructive' : 'outline'}
                disabled={update.isPending}
                onClick={() => {
                  update.reset();
                  if (status === 'ARCHIVED') setArchiving(true);
                  else change({ status });
                }}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
        {error && !archiving && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        {archiving && (
          <ConfirmDialog
            title="Отправить свадьбу в архив?"
            description="Свадьба и все данные останутся. Вернуть из архива можно в любой момент."
            confirmLabel="В архив"
            destructive
            pending={update.isPending}
            error={error}
            onClose={() => setArchiving(false)}
            onConfirm={() => change({ status: 'ARCHIVED' })}
          />
        )}
      </CardContent>
    </Card>
  );
}
