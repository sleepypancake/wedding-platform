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
  GUESTS_PER_REQUEST_LIMIT,
  type CreateHouseholdRequest,
  type Guest,
  type Household,
} from '@wedding/contracts';
import { useRef, useState } from 'react';
import { apiClient } from '@/api';
import { ConfirmDialog, FormDialog } from '@/components/dialogs';
import { CheckboxField, SelectField, TextAreaField, TextField } from '@/components/fields';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/error-message';
import { familyName, guestName, soloHouseholdName } from '@/lib/guest-list';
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
      return (
        <EditGuest
          guest={dialog.guest}
          alone={dialog.household.guests.length === 1}
          households={households}
          onClose={onClose}
        />
      );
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
  // галочки «+1» нет у гостя из семьи в несколько человек
  const plusOne = form.elements.namedItem('plusOneAllowed') as HTMLInputElement | null;

  return {
    firstName,
    lastName,
    notes,
    isChild: isChild !== undefined,
    ...(plusOne ? { plusOneAllowed: plusOne.checked } : {}),
  };
}

function GuestFields({
  guest,
  plusOne,
  validation,
}: {
  guest?: Guest;
  // «+1» бывает только у гостя, который в семье один
  plusOne: boolean;
  validation: GuestValidation;
}) {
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
      {plusOne && (
        <CheckboxField
          name="plusOneAllowed"
          label="Может прийти с +1"
          defaultChecked={guest?.plusOneAllowed}
        />
      )}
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
      <GuestFields plusOne validation={validation} />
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
      <GuestFields plusOne={household.guests.length === 0} validation={validation} />
    </FormDialog>
  );
}

function EditGuest({
  guest,
  alone,
  households,
  onClose,
}: Props & { guest: Guest; alone: boolean; households: Household[] }) {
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
      <GuestFields guest={guest} plusOne={alone} validation={validation} />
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

// Поля людей новой семьи: имя поля — «firstName-<номер строки>»
function PeopleFields({
  rows,
  onChange,
  error,
}: {
  rows: number[];
  onChange: (rows: number[]) => void;
  error: (field: string) => string | undefined;
}) {
  const addButton = useRef<HTMLButtonElement>(null);
  // номера не повторяются, иначе новая строка унаследовала бы ошибку удалённой
  const nextRow = useRef(rows.length);

  return (
    <>
      {rows.map((row, index) => (
        <fieldset key={row} className="flex flex-col gap-2 rounded-lg border p-3">
          <legend className="px-1 font-medium">Гость {index + 1}</legend>
          <TextField
            name={`firstName-${row}`}
            label="Имя"
            autoComplete="off"
            error={error(`firstName-${row}`)}
          />
          <TextField
            name={`lastName-${row}`}
            label="Фамилия"
            autoComplete="off"
            error={error(`lastName-${row}`)}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CheckboxField name={`isChild-${row}`} label="Ребёнок" />
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label={`Убрать гостя ${index + 1}`}
              onClick={() => {
                onChange(rows.filter((other) => other !== row));
                // кнопка исчезает вместе со строкой, фокус не должен потеряться
                addButton.current?.focus();
              }}
            >
              Убрать
            </Button>
          </div>
        </fieldset>
      ))}
      <Button
        ref={addButton}
        type="button"
        variant="outline"
        className="self-start aria-disabled:opacity-50"
        disabled={rows.length >= GUESTS_PER_REQUEST_LIMIT}
        // на пределе фокус всё равно должен оставаться на кнопке
        focusableWhenDisabled
        onClick={() => onChange([...rows, nextRow.current++])}
      >
        Ещё человек
      </Button>
    </>
  );
}

// пустые строки пропускаются
function readPeople(form: HTMLFormElement, rows: number[]) {
  const values = formValues(form);

  return rows
    .map((row) => ({
      row,
      firstName: values[`firstName-${row}`] ?? '',
      lastName: values[`lastName-${row}`] ?? '',
      isChild: values[`isChild-${row}`] !== undefined,
    }))
    .filter(({ firstName, lastName, isChild }) => firstName.trim() || lastName.trim() || isChild);
}

function HouseholdForm({ household, onClose }: Props & { household?: Household }) {
  const { weddingId, options, closeOnSuccess } = useListChange({ onClose });
  // два пустых места: семья обычно начинается с пары
  const [rows, setRows] = useState(household ? [] : [0, 1]);
  const validation = useValidation<string>({
    ...HOUSEHOLD_MESSAGES,
    ...Object.fromEntries(
      rows.flatMap((row) => [
        [`firstName-${row}`, GUEST_MESSAGES.firstName],
        [`lastName-${row}`, GUEST_MESSAGES.lastName],
      ]),
    ),
  });
  const create = useMutation({ ...createHouseholdMutation({ client: apiClient }), ...options });
  const update = useMutation({ ...updateHouseholdMutation({ client: apiClient }), ...options });

  const submit = (form: HTMLFormElement) => {
    const { name = '', contactPhone, contactEmail, notes } = formValues(form);
    const people = readPeople(form, rows);
    const result = createHouseholdRequestSchema.safeParse({
      name: name.trim() || familyName(people),
      contactPhone,
      contactEmail,
      notes,
      ...(household ? {} : { guests: people }),
    });

    if (!result.success) {
      const fields = result.error.issues.map(({ path }) =>
        path[0] === 'guests'
          ? `${String(path[2])}-${people[Number(path[1])]?.row}`
          : String(path[0]),
      );
      const inPeople = fields.filter((field) => field.includes('-'));
      // пустое название при ошибке в людях не ошибка: оно составится из исправленных имён
      const rest = fields.filter(
        (field) => !field.includes('-') && (field !== 'name' || name.trim() || !inPeople.length),
      );
      // сначала люди: они в окне выше названия
      return validation.fail(form, [...inPeople, ...rest]);
    }
    validation.fail(form, []);

    const body: CreateHouseholdRequest = result.data;
    if (household) {
      update.mutate({ path: { weddingId, householdId: household.id }, body }, closeOnSuccess);
    } else create.mutate({ path: { weddingId }, body }, closeOnSuccess);
  };

  return (
    <FormDialog
      title={household ? 'Изменить семью' : 'Новая семья'}
      description={household ? undefined : 'Одно приглашение на всех, кого здесь впишете'}
      submitLabel={household ? 'Сохранить' : 'Добавить'}
      pending={create.isPending || update.isPending}
      error={failure(create.error ?? update.error)}
      onClose={onClose}
      onSubmit={submit}
    >
      {!household && <PeopleFields rows={rows} onChange={setRows} error={validation.error} />}
      <TextField
        name="name"
        label="Название семьи"
        required={Boolean(household)}
        autoComplete="off"
        defaultValue={household?.name}
        hint={household ? undefined : 'Если не заполнить, составится из имён: «Михаил & Анна»'}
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
