import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import {
  GUEST_NAME_MAX_LENGTH,
  type GuestInvitation,
  type SubmitRsvpRequest,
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
  type InvitationResult,
} from '@wedding/site-kit';
import { guestName } from '@/lib/invite/format';
import type { Messages } from '@/lib/invite/messages';
import { QuestionField } from './question-field';

export type SubmitFailure = Exclude<InvitationResult['kind'], 'ok'>;

export function RsvpForm({
  invitation,
  locale,
  messages,
  onSubmit,
  onCancel,
  onReload,
}: {
  invitation: GuestInvitation;
  locale: string;
  messages: Messages;
  onSubmit: (request: SubmitRsvpRequest) => Promise<SubmitFailure | null>;
  // есть, пока у гостя уже есть сохранённый ответ
  onCancel?: () => void;
  onReload: () => void;
}) {
  const [form, setForm] = useState(() => createFormState(invitation));
  const [attempts, setAttempts] = useState(0);
  const [failure, setFailure] = useState<SubmitFailure | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const summaryRef = useRef<HTMLDivElement>(null);
  const idBase = useId();

  const main = invitation.languages[0] ?? locale;
  // после первой попытки ошибки обновляются по мере правки
  const check = validateForm(invitation, form);
  const errors = attempts > 0 ? check : null;
  const summary =
    errors && !errors.valid
      ? messages.errorSummary
      : failure
        ? messages.submitErrors[failure]
        : null;

  // сводка получает фокус: читалка экрана озвучит, что пошло не так
  useEffect(() => {
    if (attempts > 0 || failure) summaryRef.current?.focus();
  }, [attempts, failure]);

  const errorText = (code: FormErrorCode | undefined) => {
    if (!code) return undefined;
    const text = messages.errors[code];
    return typeof text === 'function' ? text(GUEST_NAME_MAX_LENGTH) : text;
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setFailure(null);
    if (!check.valid) {
      setAttempts((count) => count + 1);
      return;
    }

    setSubmitting(true);
    const result = await onSubmit(toRequest(invitation, form));
    setSubmitting(false);
    if (result) setFailure(result);
  }

  return (
    <form className="invite-form" onSubmit={submit} noValidate>
      <div ref={summaryRef} tabIndex={-1} role="alert" className="invite-summary" hidden={!summary}>
        {summary}
        {failure === 'conflict' ? (
          <button type="button" className="invite-link" onClick={onReload}>
            {messages.reload}
          </button>
        ) : null}
      </div>

      <h2>{messages.guestsHeading}</h2>
      {invitation.guests.map((guest) => {
        const draft = form.guests[guest.id];
        const name = guestName(guest);
        const code = errors?.guests[guest.id];
        const errorId = `${idBase}-guest-${guest.id}`;
        return (
          <fieldset
            key={guest.id}
            className="invite-guest"
            aria-describedby={code ? errorId : undefined}
          >
            <legend>
              {name}
              {guest.isChild ? (
                <>
                  {' '}
                  <span className="invite-hint">({messages.child})</span>
                </>
              ) : null}
            </legend>
            {(['ACCEPTED', 'DECLINED'] as const).map((attendance) => (
              <label key={attendance} className="invite-choice">
                <input
                  type="radio"
                  name={`${idBase}-attendance-${guest.id}`}
                  checked={draft?.attendance === attendance}
                  onChange={() => setForm((state) => setAttendance(state, guest.id, attendance))}
                />
                <span>
                  {attendance === 'ACCEPTED' ? messages.attending : messages.notAttending}
                </span>
              </label>
            ))}
            {code ? (
              <p id={errorId} className="invite-error">
                {errorText(code)}
              </p>
            ) : null}

            {guest.plusOneAllowed && draft?.attendance === 'ACCEPTED' ? (
              <div className="invite-plus-one">
                <label className="invite-choice">
                  <input
                    type="checkbox"
                    checked={draft.plusOne}
                    onChange={(event) =>
                      setForm((state) => setPlusOne(state, guest.id, event.target.checked))
                    }
                  />
                  <span>{messages.plusOne}</span>
                </label>
                {draft.plusOne ? (
                  <div className="invite-field">
                    <label htmlFor={`${idBase}-plus-${guest.id}`}>{messages.plusOneName}</label>
                    <input
                      id={`${idBase}-plus-${guest.id}`}
                      type="text"
                      value={draft.plusOneName}
                      onChange={(event) =>
                        setForm((state) => setPlusOne(state, guest.id, true, event.target.value))
                      }
                    />
                  </div>
                ) : null}
              </div>
            ) : null}
          </fieldset>
        );
      })}

      {invitation.questions.length > 0 ? <h2>{messages.questionsHeading}</h2> : null}
      {invitation.questions.map((question) =>
        targetsOf(question, invitation, form).map((target) => {
          const key = answerKey(question.id, target);
          const guest = invitation.guests.find(({ id }) => id === target);
          return (
            <QuestionField
              key={key}
              question={question}
              guestName={guest ? guestName(guest) : null}
              value={form.answers[key]}
              error={errorText(errors?.answers[key])}
              locale={locale}
              main={main}
              messages={messages}
              onChange={(value) => setForm((state) => setAnswer(state, question.id, target, value))}
            />
          );
        }),
      )}

      <div className="invite-actions">
        <button type="submit" className="invite-button" disabled={submitting}>
          {submitting ? messages.submitting : messages.submit}
        </button>
        {onCancel ? (
          <button type="button" className="invite-link" onClick={onCancel} disabled={submitting}>
            {messages.cancelEdit}
          </button>
        ) : null}
      </div>
    </form>
  );
}
