import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createWeddingMutation } from '@wedding/api-client/react-query';
import { createWeddingRequestSchema, DEFAULT_TIMEZONE } from '@wedding/contracts';
import { useNavigate } from 'react-router';
import { apiClient } from '@/api';
import { FormDialog } from '@/components/dialogs';
import { TextField } from '@/components/fields';
import { errorMessage } from '@/lib/error-message';
import { formValues, useValidation } from '@/lib/use-validation';
import { EventDateFields, readEventDate } from '@/pages/event-date-fields';
import { sessionQuery } from '@/session';

const MESSAGES = {
  name: 'Введите название, не длиннее 200 символов',
  slug: 'Латинские буквы в нижнем регистре, цифры и дефисы, до 63 символов',
  eventDate: 'Проверьте дату',
  timezone: 'Выберите часовой пояс',
};

export function CreateWeddingDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const validation = useValidation(MESSAGES);
  const create = useMutation({
    ...createWeddingMutation({ client: apiClient }),
    // страница свадьбы берёт роль и права из списка сессии
    onSuccess: () => queryClient.invalidateQueries({ queryKey: sessionQuery.queryKey }),
  });

  const submit = (form: HTMLFormElement) => {
    const { name, slug } = formValues(form);
    const date = readEventDate(form);
    if (date.eventDate === undefined) return validation.fail(form, ['eventDate']);

    const body = validation.validate(form, createWeddingRequestSchema, { name, slug, ...date });
    if (!body) return;
    // после отмены окна переход не происходит
    create.mutate({ body }, { onSuccess: (wedding) => void navigate(`/weddings/${wedding.id}`) });
  };

  return (
    <FormDialog
      title="Новая свадьба"
      submitLabel="Создать"
      pending={create.isPending}
      error={create.isError ? errorMessage(create.error, { 409: 'Такой адрес уже занят' }) : ''}
      onClose={onClose}
      onSubmit={submit}
    >
      <TextField name="name" label="Название" required error={validation.error('name')} />
      <TextField
        name="slug"
        label="Адрес (slug)"
        required
        autoCapitalize="none"
        spellCheck={false}
        hint="Например, anna-petr. Войдёт в адрес сайта"
        error={validation.error('slug')}
      />
      <EventDateFields
        eventDate={null}
        timezone={DEFAULT_TIMEZONE}
        error={validation.error('eventDate')}
      />
    </FormDialog>
  );
}
