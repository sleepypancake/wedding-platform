import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getResponsesOptions,
  getRsvpHistoryOptions,
  submitRsvpAsMemberMutation,
} from '@wedding/api-client/react-query';
import type {
  AnswerValue,
  Attendance,
  GuestQuestion,
  HouseholdResponse,
  ResponsesOverview,
} from '@wedding/contracts';
import {
  answerKey,
  createFormState,
  setAnswer,
  setAttendance,
  setPlusOne,
  targetsOf,
  toRequest,
  validateForm,
  type FormErrorCode,
  type FormInvitation,
  type FormState,
} from '@wedding/site-kit';
import { useId, useState } from 'react';
import { apiClient } from '@/api';
import { CONTENT_CLASS, FormDialog, WIDE_CLASS } from '@/components/dialogs';
import { EmptyState } from '@/components/empty-state';
import { CheckboxField, NativeSelectField, TextAreaField, TextField } from '@/components/fields';
import { QueryState } from '@/components/query-state';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { errorMessage } from '@/lib/error-message';
import { formatDateTime } from '@/lib/event-date';
import { textOf } from '@/lib/responses';
import { describeHistory, historyTruncated } from '@/lib/rsvp-diff';
import { FORM_ERROR_TEXT, SUBMIT_ERRORS, deadlinePassed, toFormInvitation } from '@/lib/rsvp-form';
import { useWedding } from '@/pages/wedding/wedding-context';

const guestName = ({ firstName, lastName }: { firstName: string; lastName: string | null }) =>
  [firstName, lastName].filter(Boolean).join(' ');

const errorText = (code: FormErrorCode | undefined) => (code ? FORM_ERROR_TEXT[code] : undefined);

// ---- «Ответить за гостей» / «Изменить ответ» (ADR-02 rsvp-site) ----

export function RsvpAnswerDialog({
  household,
  overview,
  languages,
  rsvpDeadline,
  onClose,
}: {
  household: HouseholdResponse;
  overview: ResponsesOverview;
  languages: string[];
  rsvpDeadline: string | null;
  onClose: () => void;
}) {
  const { wedding } = useWedding();
  const weddingId = wedding.id;
  const queryClient = useQueryClient();
  // Окно работает с семьёй и анкетой на момент открытия: «Ответы» могут перечитаться, пока оно
  // открыто (возврат в окно браузера, неудачная отправка), а форма должна совпадать с полями
  const [invitation] = useState(() => toFormInvitation(household, overview.questions));
  const [form, setForm] = useState(() => createFormState(invitation));
  // ошибки показываются после первой попытки сохранить и дальше обновляются на ходу
  const [tried, setTried] = useState(false);
  const check = validateForm(invitation, form, { mode: 'admin' });
  const errors = tried ? check : null;

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: getResponsesOptions({ client: apiClient, path: { weddingId } }).queryKey,
      }),
      queryClient.invalidateQueries({
        queryKey: getRsvpHistoryOptions({
          client: apiClient,
          path: { weddingId, invitationId: household.invitationId },
        }).queryKey,
      }),
    ]);
  const save = useMutation({
    ...submitRsvpAsMemberMutation({ client: apiClient }),
    // и после неудачи: семью или анкету мог изменить кто-то другой
    onSettled: refresh,
    onSuccess: onClose,
  });

  const error =
    errors && !errors.valid
      ? 'Проверьте отмеченные поля'
      : save.error
        ? errorMessage(save.error, SUBMIT_ERRORS)
        : undefined;

  return (
    <FormDialog
      wide
      title={household.submittedAt === null ? 'Ответить за гостей' : 'Изменить ответ'}
      description={
        <>
          {household.householdName}. Обязательные вопросы можно оставить без ответа.
          {deadlinePassed(rsvpDeadline) && (
            <span className="mt-2 block rounded-lg bg-secondary/60 p-2 text-foreground">
              Срок ответа прошёл, гости ответ уже не меняют.
            </span>
          )}
        </>
      }
      pending={save.isPending}
      error={error}
      submitLabel="Сохранить ответ"
      onClose={onClose}
      onSubmit={() => {
        setTried(true);
        if (!check.valid) return;
        save.mutate({
          path: { weddingId, invitationId: household.invitationId },
          body: toRequest(invitation, form),
        });
      }}
    >
      {invitation.guests.map((guest) => (
        <GuestFields
          key={guest.id}
          guest={guest}
          draft={form.guests[guest.id]!}
          error={errorText(errors?.guests[guest.id])}
          onAttendance={(attendance) => setForm(setAttendance(form, guest.id, attendance))}
          onPlusOne={(plusOne, name) => setForm(setPlusOne(form, guest.id, plusOne, name))}
        />
      ))}
      {invitation.questions.flatMap((question) =>
        targetsOf(question, invitation, form).map((target) => {
          const key = answerKey(question.id, target);
          const guest = invitation.guests.find(({ id }) => id === target);
          return (
            <QuestionInput
              key={key}
              question={question}
              label={`${textOf(question.label, languages)}${guest ? ` — ${guestName(guest)}` : ''}`}
              languages={languages}
              value={form.answers[key]}
              error={errorText(errors?.answers[key])}
              onChange={(value) => setForm(setAnswer(form, question.id, target, value))}
            />
          );
        }),
      )}
    </FormDialog>
  );
}

function GuestFields({
  guest,
  draft,
  error,
  onAttendance,
  onPlusOne,
}: {
  guest: FormInvitation['guests'][number];
  draft: FormState['guests'][string];
  error: string | undefined;
  onAttendance: (attendance: Attendance) => void;
  onPlusOne: (plusOne: boolean, name?: string) => void;
}) {
  const errorId = `attendance-error-${guest.id}`;

  return (
    <fieldset
      className="flex flex-col gap-2 rounded-lg border border-border p-3"
      aria-describedby={error ? errorId : undefined}
    >
      <legend className="px-1 font-medium">
        {guestName(guest)}
        {guest.isChild ? ' (ребёнок)' : ''}
      </legend>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {(
          [
            ['ACCEPTED', 'Придёт'],
            ['DECLINED', 'Не придёт'],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className="flex items-center gap-2">
            <input
              type="radio"
              name={`attendance-${guest.id}`}
              className="size-4 accent-primary"
              checked={draft.attendance === value}
              aria-invalid={Boolean(error)}
              onChange={() => onAttendance(value)}
            />
            {label}
          </label>
        ))}
      </div>
      {error && (
        <p id={errorId} className="text-destructive">
          {error}
        </p>
      )}
      {guest.plusOneAllowed && draft.attendance === 'ACCEPTED' && (
        <>
          <CheckboxField
            label="Придёт с «+1»"
            checked={draft.plusOne}
            onChange={(event) => onPlusOne(event.target.checked)}
          />
          {draft.plusOne && (
            <TextField
              label="Имя спутника (необязательно)"
              value={draft.plusOneName}
              autoComplete="off"
              onChange={(event) => onPlusOne(true, event.target.value)}
            />
          )}
        </>
      )}
    </fieldset>
  );
}

function QuestionInput({
  question,
  label,
  languages,
  value,
  error,
  onChange,
}: {
  question: GuestQuestion;
  label: string;
  languages: string[];
  value: AnswerValue | undefined;
  error: string | undefined;
  onChange: (value: AnswerValue | undefined) => void;
}) {
  const text = typeof value === 'string' ? value : '';
  const errorId = useId();

  switch (question.type) {
    case 'TEXT':
      return (
        <TextField
          label={label}
          error={error}
          value={text}
          onChange={(event) => onChange(event.target.value)}
        />
      );
    case 'TEXTAREA':
      return (
        <TextAreaField
          label={label}
          error={error}
          value={text}
          onChange={(event) => onChange(event.target.value)}
        />
      );
    case 'NUMBER':
      return (
        <TextField
          label={label}
          error={error}
          type="number"
          inputMode="decimal"
          value={typeof value === 'number' ? String(value) : ''}
          onChange={(event) =>
            onChange(event.target.value === '' ? undefined : Number(event.target.value))
          }
        />
      );
    case 'BOOLEAN':
      return (
        <NativeSelectField
          label={label}
          error={error}
          value={value === true ? 'yes' : value === false ? 'no' : ''}
          onChange={(event) =>
            onChange(event.target.value === '' ? undefined : event.target.value === 'yes')
          }
        >
          <option value="">Нет ответа</option>
          <option value="yes">Да</option>
          <option value="no">Нет</option>
        </NativeSelectField>
      );
    case 'SINGLE_CHOICE':
      return (
        <NativeSelectField
          label={label}
          error={error}
          value={text}
          onChange={(event) => onChange(event.target.value || undefined)}
        >
          <option value="">Нет ответа</option>
          {question.options.map((option) => (
            <option key={option.value} value={option.value}>
              {textOf(option.label, languages) || option.value}
            </option>
          ))}
        </NativeSelectField>
      );
    case 'MULTIPLE_CHOICE': {
      const chosen = Array.isArray(value) ? value : [];
      return (
        <fieldset className="flex flex-col gap-2" aria-describedby={error ? errorId : undefined}>
          <legend className="mb-2 text-sm font-medium">{label}</legend>
          {question.options.map((option) => (
            <CheckboxField
              key={option.value}
              label={textOf(option.label, languages) || option.value}
              checked={chosen.includes(option.value)}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...chosen, option.value]
                    : chosen.filter((item) => item !== option.value),
                )
              }
            />
          ))}
          {error && (
            <p id={errorId} className="text-destructive">
              {error}
            </p>
          )}
        </fieldset>
      );
    }
  }
}

// ---- «История» ответа (ADR-03 rsvp-site) ----

export function RsvpHistoryDialog({
  household,
  overview,
  languages,
  onClose,
}: {
  household: HouseholdResponse;
  overview: ResponsesOverview;
  languages: string[];
  onClose: () => void;
}) {
  const { wedding } = useWedding();
  const history = useQuery(
    getRsvpHistoryOptions({
      client: apiClient,
      path: { weddingId: wedding.id, invitationId: household.invitationId },
    }),
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={`${CONTENT_CLASS} ${WIDE_CLASS}`}>
        <DialogHeader>
          <DialogTitle>История ответа</DialogTitle>
          <DialogDescription>
            {household.householdName}: кто, когда и что менял, от новых правок к старым.
          </DialogDescription>
        </DialogHeader>
        <QueryState query={history}>
          {(entries) =>
            entries.length === 0 ? (
              <EmptyState title="Правок пока нет" hint="История появится после первого ответа" />
            ) : (
              <HistoryList
                entries={entries}
                context={{ guests: household.guests, questions: overview.questions, languages }}
              />
            )
          }
        </QueryState>
      </DialogContent>
    </Dialog>
  );
}

function HistoryList({
  entries,
  context,
}: {
  entries: Parameters<typeof describeHistory>[0];
  context: Parameters<typeof describeHistory>[1];
}) {
  const truncated = historyTruncated(entries);

  return (
    <>
      <ol aria-label="Версии ответа" className="flex flex-col gap-3">
        {describeHistory(entries, context).map((item) => (
          <li
            key={item.id}
            className="flex flex-col gap-1 border-t border-border pt-3 first:border-t-0 first:pt-0"
          >
            <p className="text-muted-foreground">
              <time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time>
              {' · '}
              <span className="font-medium text-foreground">{item.author}</span>
            </p>
            {item.first && (
              <p className="text-muted-foreground">
                {truncated ? 'Ответ на этот момент:' : 'Первый ответ:'}
              </p>
            )}
            <ul className="list-disc pl-5 break-words">
              {item.changes.map((change, index) => (
                // одинаковые строки возможны: два удалённых гостя подписываются одинаково
                <li key={index}>{change}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {truncated && (
        <p className="text-muted-foreground">Показаны последние {entries.length} правок.</p>
      )}
    </>
  );
}
