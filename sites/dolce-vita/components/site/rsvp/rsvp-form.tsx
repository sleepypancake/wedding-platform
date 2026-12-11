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
} from '@wedding/site-kit';
import type { RsvpSubmitFailure, RsvpUi } from '@/content/ui';

import { guestName } from '@/lib/invite/format';
import { QuestionField } from './question-field';

// Форма ответа семьи по кадру «07 · RSVP» (план rsvp-site, ADR-01): поля макета сопоставлены
// модели — «Сможете прийти?» у каждого приглашённого, «+1» вместо счётчика гостей, вопросы
// анкеты пары вместо постоянных «питания» и «аллергий».
export function RsvpForm({
  invitation,
  locale,
  ui,
  onSubmit,
  onCancel,
  onReload,
}: {
  invitation: GuestInvitation;
  locale: string;
  ui: RsvpUi;
  onSubmit: (request: SubmitRsvpRequest) => Promise<RsvpSubmitFailure | null>;
  // есть, пока у гостя уже есть сохранённый ответ
  onCancel?: () => void;
  onReload: () => void;
}) {
  const [form, setForm] = useState(() => createFormState(invitation));
  const [attempts, setAttempts] = useState(0);
  const [failure, setFailure] = useState<RsvpSubmitFailure | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const summaryRef = useRef<HTMLDivElement>(null);
  const idBase = useId();

  const main = invitation.languages[0] ?? locale;
  // после первой попытки ошибки обновляются по мере правки
  const check = validateForm(invitation, form);
  const errors = attempts > 0 ? check : null;
  const summary =
    errors && !errors.valid ? ui.errorSummary : failure ? ui.submitErrors[failure] : null;

  // сводка получает фокус: читалка экрана озвучит, что пошло не так
  useEffect(() => {
    if (attempts > 0 || failure) summaryRef.current?.focus();
  }, [attempts, failure]);

  const errorText = (code: FormErrorCode | undefined) => {
    if (!code) return undefined;
    const text = ui.errors[code];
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
    <form className="rsvp-form" onSubmit={submit} noValidate>
      <div ref={summaryRef} tabIndex={-1} role="alert" className="rsvp-summary" hidden={!summary}>
        {summary}
        {failure === 'conflict' ? (
          <button type="button" className="rsvp-link" onClick={onReload}>
            {ui.reload}
          </button>
        ) : null}
      </div>

      <p className="rsvp-label">{ui.attendanceQuestion}</p>
      {invitation.guests.map((guest) => {
        const draft = form.guests[guest.id];
        const code = errors?.guests[guest.id];
        const errorId = `${idBase}-guest-${guest.id}`;
        const plusId = `${idBase}-plus-${guest.id}`;
        return (
          <fieldset
            key={guest.id}
            className="rsvp-guest"
            aria-describedby={code ? errorId : undefined}
          >
            <legend className="rsvp-guest-name">
              {guestName(guest)}
              {guest.isChild ? <span className="rsvp-hint"> · {ui.child}</span> : null}
            </legend>
            <div className="rsvp-choices">
              {(['ACCEPTED', 'DECLINED'] as const).map((attendance) => (
                <label key={attendance} className="rsvp-choice">
                  <input
                    type="radio"
                    name={`${idBase}-attendance-${guest.id}`}
                    checked={draft?.attendance === attendance}
                    onChange={() => setForm((state) => setAttendance(state, guest.id, attendance))}
                  />
                  <span>{attendance === 'ACCEPTED' ? ui.attending : ui.notAttending}</span>
                </label>
              ))}
            </div>
            {code ? (
              <p id={errorId} className="rsvp-error">
                {errorText(code)}
              </p>
            ) : null}

            {guest.plusOneAllowed && draft?.attendance === 'ACCEPTED' ? (
              <div className="rsvp-plus-one">
                <label className="rsvp-check">
                  <input
                    type="checkbox"
                    checked={draft.plusOne}
                    onChange={(event) =>
                      setForm((state) => setPlusOne(state, guest.id, event.target.checked))
                    }
                  />
                  <span>{ui.plusOne}</span>
                </label>
                {draft.plusOne ? (
                  <div className="rsvp-field">
                    <label htmlFor={plusId} className="rsvp-label">
                      {ui.plusOneName} <span className="rsvp-hint">{ui.optional}</span>
                    </label>
                    <input
                      id={plusId}
                      type="text"
                      className="rsvp-input"
                      placeholder={ui.plusOnePlaceholder}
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

      {invitation.questions.flatMap((question) =>
        targetsOf(question, invitation, form).map((target) => {
          const key = answerKey(question.id, target);
          const guest = invitation.guests.find(({ id }) => id === target);
          return (
            <QuestionField
              key={key}
              question={question}
              // одному гостю подпись «для кого» не нужна
              guestName={guest && invitation.guests.length > 1 ? guestName(guest) : null}
              value={form.answers[key]}
              error={errorText(errors?.answers[key])}
              locale={locale}
              main={main}
              ui={ui}
              onChange={(value) => setForm((state) => setAnswer(state, question.id, target, value))}
            />
          );
        }),
      )}

      <div className="rsvp-actions">
        <button type="submit" className="rsvp-button" disabled={submitting}>
          {submitting ? (
            ui.submitting
          ) : (
            <>
              {ui.submit}
              <span aria-hidden="true">{'  ↗'}</span>
            </>
          )}
        </button>
        {onCancel ? (
          <button type="button" className="rsvp-link" onClick={onCancel} disabled={submitting}>
            {ui.cancelEdit}
          </button>
        ) : null}
        <p className="rsvp-footnote">{ui.footnote}</p>
      </div>
    </form>
  );
}
