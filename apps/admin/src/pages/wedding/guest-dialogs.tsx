import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  createGuestMutation,
  createHouseholdMutation,
  deleteGuestMutation,
  deleteHouseholdMutation,
  listHouseholdsOptions,
  updateGuestMutation,
  updateHouseholdMutation,
} from '@wedding/api-client/react-query';
import {
  createGuestRequestSchema,
  createHouseholdRequestSchema,
  type Guest,
  type Household,
} from '@wedding/contracts';
import { apiClient } from '@/api';
import { ConfirmDialog, FormDialog } from '@/components/dialogs';
import { CheckboxField, SelectField, TextAreaField, TextField } from '@/components/fields';
import { errorMessage } from '@/lib/error-message';
import { guestName, soloHouseholdName } from '@/lib/guest-list';
import { formValues, useValidation } from '@/lib/use-validation';
import { useWedding } from '@/pages/wedding/wedding-context';

export type GuestDialog =
  | { kind: 'add-guest' | 'add-household' }
  | { kind: 'add-member' | 'edit-household' | 'delete-household'; household: Household }
  | { kind: 'edit-guest' | 'delete-guest'; household: Household; guest: Guest };

interface Props {
  onClose: () => void;
}

export function GuestDialogs({
  dialog,
  households,
  onClose,
}: Props & { dialog: GuestDialog; households: Household[] }) {
  switch (dialog.kind) {
    case 'add-guest':
      return <AddSoloGuest onClose={onClose} />;
    case 'add-household':
      return <HouseholdForm onClose={onClose} />;
    case 'edit-household':
      return <HouseholdForm household={dialog.household} onClose={onClose} />;
    case 'add-member':
      return <AddToHousehold household={dialog.household} onClose={onClose} />;
    case 'edit-guest':
      return <EditGuest guest={dialog.guest} households={households} onClose={onClose} />;
    case 'delete-guest':
      return <DeleteGuest household={dialog.household} guest={dialog.guest} onClose={onClose} />;
    case 'delete-household':
      return <DeleteHousehold household={dialog.household} onClose={onClose} />;
  }
}

// Общее для всех изменений списка: перечитать список и закрыть окно
function useListChange({ onClose }: Props) {
  const { wedding } = useWedding();
  const queryClient = useQueryClient();
  const { queryKey } = listHouseholdsOptions({
    client: apiClient,
    path: { weddingId: wedding.id },
  });

  return {
    weddingId: wedding.id,
    options: {
      // и после неудачи: запись мог изменить или удалить кто-то другой
      onSettled: () => queryClient.invalidateQueries({ queryKey }),
    },
    // передаётся в mutate: после отмены окна не сработает и не закроет другое
    closeOnSuccess: { onSuccess: () => onClose() },
  };
}

const failure = (error: unknown) =>
  error ? errorMessage(error, { 409: 'Список заполнен: больше добавить нельзя' }) : '';

const GUEST_MESSAGES = {
  firstName: 'Введите имя, не длиннее 100 символов',
  lastName: 'Фамилия не длиннее 100 символов',
  notes: 'Заметка не длиннее 1000 символов',
};

type GuestValidation = ReturnType<typeof useValidation<keyof typeof GUEST_MESSAGES>>;

function readGuest(form: HTMLFormElement) {
  const { firstName, lastName, notes, isChild } = formValues(form);

  return { firstName, lastName, notes, isChild: isChild !== undefined };
}

function GuestFields({ guest, validation }: { guest?: Guest; validation: GuestValidation }) {
  return (
    <>
      <TextField
        name="firstName"
        label="Имя"
        required
        autoComplete="off"
        defaultValue={guest?.firstName}
        error={validation.error('firstName')}
      />
      <TextField
        name="lastName"
        label="Фамилия"
        autoComplete="off"
        defaultValue={guest?.lastName ?? ''}
        error={validation.error('lastName')}
      />
      <CheckboxField name="isChild" label="Ребёнок" defaultChecked={guest?.isChild} />
      <TextAreaField
        name="notes"
        label="Заметка"
        defaultValue={guest?.notes ?? ''}
        error={validation.error('notes')}
      />
    </>
  );
}

function AddSoloGuest({ onClose }: Props) {
  const { weddingId, options, closeOnSuccess } = useListChange({ onClose });
  const validation = useValidation(GUEST_MESSAGES);
  const create = useMutation({ ...createHouseholdMutation({ client: apiClient }), ...options });

  return (
    <FormDialog
      title="Новый гость"
      description="Для гостя заведётся отдельная семья с его именем"
      submitLabel="Добавить"
      pending={create.isPending}
      error={failure(create.error)}
      onClose={onClose}
      onSubmit={(form) => {
        const guest = validation.validate(form, createGuestRequestSchema, readGuest(form));
        if (!guest) return;
        create.mutate(
          { path: { weddingId }, body: { name: soloHouseholdName(guest), guests: [guest] } },
          closeOnSuccess,
        );
      }}
    >
      <GuestFields validation={validation} />
    </FormDialog>
  );
}

function AddToHousehold({ household, onClose }: Props & { household: Household }) {
  const { weddingId, options, closeOnSuccess } = useListChange({ onClose });
  const validation = useValidation(GUEST_MESSAGES);
  const create = useMutation({ ...createGuestMutation({ client: apiClient }), ...options });

  return (
    <FormDialog
      title="Новый гость в семье"
      description={household.name}
      submitLabel="Добавить"
      pending={create.isPending}
      error={failure(create.error)}
      onClose={onClose}
      onSubmit={(form) => {
        const body = validation.validate(form, createGuestRequestSchema, readGuest(form));
        if (!body) return;
        create.mutate({ path: { weddingId, householdId: household.id }, body }, closeOnSuccess);
      }}
    >
      <GuestFields validation={validation} />
    </FormDialog>
  );
}

function EditGuest({
  guest,
  households,
  onClose,
}: Props & { guest: Guest; households: Household[] }) {
  const { weddingId, options, closeOnSuccess } = useListChange({ onClose });
  const validation = useValidation(GUEST_MESSAGES);
  const update = useMutation({ ...updateGuestMutation({ client: apiClient }), ...options });

  return (
    <FormDialog
      title="Изменить гостя"
      submitLabel="Сохранить"
      pending={update.isPending}
      error={failure(update.error)}
      onClose={onClose}
      onSubmit={(form) => {
        const body = validation.validate(form, createGuestRequestSchema, readGuest(form));
        if (!body) return;
        const { householdId } = formValues(form);
        update.mutate(
          {
            path: { weddingId, guestId: guest.id },
            body: { ...body, ...(householdId !== guest.householdId ? { householdId } : {}) },
          },
          closeOnSuccess,
        );
      }}
    >
      <GuestFields guest={guest} validation={validation} />
      <SelectField
        name="householdId"
        label="Семья"
        items={households.map(({ id, name }) => ({ value: id, label: name }))}
        defaultValue={guest.householdId}
      />
    </FormDialog>
  );
}

const HOUSEHOLD_MESSAGES = {
  name: 'Введите название семьи, не длиннее 200 символов',
  contactEmail: 'Некорректный email',
  contactPhone: 'Телефон не длиннее 40 символов',
  notes: 'Заметка не длиннее 1000 символов',
};

function HouseholdForm({ household, onClose }: Props & { household?: Household }) {
  const { weddingId, options, closeOnSuccess } = useListChange({ onClose });
  const validation = useValidation(HOUSEHOLD_MESSAGES);
  const create = useMutation({ ...createHouseholdMutation({ client: apiClient }), ...options });
  const update = useMutation({ ...updateHouseholdMutation({ client: apiClient }), ...options });

  return (
    <FormDialog
      title={household ? 'Изменить семью' : 'Новая семья'}
      submitLabel={household ? 'Сохранить' : 'Добавить'}
      pending={create.isPending || update.isPending}
      error={failure(create.error ?? update.error)}
      onClose={onClose}
      onSubmit={(form) => {
        const body = validation.validate(form, createHouseholdRequestSchema, formValues(form));
        if (!body) return;
        if (household) {
          update.mutate({ path: { weddingId, householdId: household.id }, body }, closeOnSuccess);
        } else create.mutate({ path: { weddingId }, body }, closeOnSuccess);
      }}
    >
      <TextField
        name="name"
        label="Название семьи"
        required
        autoComplete="off"
        defaultValue={household?.name}
        error={validation.error('name')}
      />
      <TextField
        type="tel"
        name="contactPhone"
        label="Телефон"
        autoComplete="off"
        defaultValue={household?.contactPhone ?? ''}
        error={validation.error('contactPhone')}
      />
      <TextField
        type="email"
        name="contactEmail"
        label="Email"
        autoComplete="off"
        defaultValue={household?.contactEmail ?? ''}
        error={validation.error('contactEmail')}
      />
      <TextAreaField
        name="notes"
        label="Заметка"
        defaultValue={household?.notes ?? ''}
        error={validation.error('notes')}
      />
    </FormDialog>
  );
}

function DeleteGuest({
  household,
  guest,
  onClose,
}: Props & { household: Household; guest: Guest }) {
  const { weddingId, options, closeOnSuccess } = useListChange({ onClose });
  const remove = useMutation({ ...deleteGuestMutation({ client: apiClient }), ...options });
  const last = household.guests.length === 1;

  return (
    <ConfirmDialog
      title="Удалить гостя?"
      description={`Гость «${guestName(guest)}» будет удалён насовсем.${
        last ? ` Семья «${household.name}» останется без гостей.` : ''
      }`}
      confirmLabel="Удалить"
      destructive
      pending={remove.isPending}
      error={failure(remove.error)}
      onClose={onClose}
      onConfirm={() => remove.mutate({ path: { weddingId, guestId: guest.id } }, closeOnSuccess)}
    />
  );
}

function DeleteHousehold({ household, onClose }: Props & { household: Household }) {
  const { weddingId, options, closeOnSuccess } = useListChange({ onClose });
  const remove = useMutation({ ...deleteHouseholdMutation({ client: apiClient }), ...options });

  return (
    <ConfirmDialog
      title="Удалить семью?"
      description={`Семья «${household.name}» будет удалена насовсем вместе с гостями: ${household.guests.length}.`}
      confirmLabel="Удалить"
      destructive
      pending={remove.isPending}
      error={failure(remove.error)}
      onClose={onClose}
      onConfirm={() =>
        remove.mutate({ path: { weddingId, householdId: household.id } }, closeOnSuccess)
      }
    />
  );
}
