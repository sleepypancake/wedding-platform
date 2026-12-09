import { useId, useState, type ReactNode } from 'react';
import type { AnswerValue, GuestQuestion } from '@wedding/contracts';
import { pickText } from '@wedding/site-kit';
import type { Messages } from '@/lib/invite/messages';

export interface QuestionFieldProps {
  question: GuestQuestion;
  // кому задан вопрос; null — семье целиком
  guestName: string | null;
  value: AnswerValue | undefined;
  error: string | undefined;
  locale: string;
  main: string;
  messages: Messages;
  onChange: (value: AnswerValue | undefined) => void;
}

export function QuestionField(props: QuestionFieldProps) {
  const { question, guestName, error, locale, main, messages } = props;
  const errorId = useId();
  const label = pickText(question.label, locale, main);

  const title = (
    <>
      {label}
      {question.isRequired ? null : <span className="invite-hint"> {messages.optional}</span>}
      {guestName ? <span className="invite-sub">{messages.forGuest(guestName)}</span> : null}
    </>
  );
  const described = error ? errorId : undefined;
  const message = error ? (
    <p id={errorId} className="invite-error">
      {error}
    </p>
  ) : null;

  switch (question.type) {
    case 'TEXT':
    case 'TEXTAREA':
    case 'NUMBER':
      return (
        <div className="invite-field">
          <TextControl {...props} title={title} describedBy={described} />
          {message}
        </div>
      );
    case 'BOOLEAN':
      return (
        <fieldset className="invite-field" aria-describedby={described}>
          <legend>{title}</legend>
          <Choice
            type="radio"
            checked={props.value === true}
            label={messages.yes}
            onChange={() => props.onChange(true)}
          />
          <Choice
            type="radio"
            checked={props.value === false}
            label={messages.no}
            onChange={() => props.onChange(false)}
          />
          {message}
        </fieldset>
      );
    case 'SINGLE_CHOICE':
      return (
        <fieldset className="invite-field" aria-describedby={described}>
          <legend>{title}</legend>
          {question.options.map((option) => (
            <Choice
              key={option.value}
              type="radio"
              checked={props.value === option.value}
              label={pickText(option.label, locale, main)}
              onChange={() => props.onChange(option.value)}
            />
          ))}
          {message}
        </fieldset>
      );
    case 'MULTIPLE_CHOICE': {
      const chosen = Array.isArray(props.value) ? props.value : [];
      return (
        <fieldset className="invite-field" aria-describedby={described}>
          <legend>{title}</legend>
          {question.options.map((option) => (
            <Choice
              key={option.value}
              type="checkbox"
              checked={chosen.includes(option.value)}
              label={pickText(option.label, locale, main)}
              onChange={(checked) =>
                props.onChange(
                  checked
                    ? [...chosen, option.value]
                    : chosen.filter((item) => item !== option.value),
                )
              }
            />
          ))}
          {message}
        </fieldset>
      );
    }
  }
}

function Choice({
  type,
  checked,
  label,
  onChange,
}: {
  type: 'radio' | 'checkbox';
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="invite-choice">
      <input type={type} checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

function TextControl({
  question,
  value,
  onChange,
  title,
  describedBy,
}: QuestionFieldProps & { title: ReactNode; describedBy: string | undefined }) {
  const id = useId();
  const invalid = describedBy !== undefined;

  // число хранится текстом, пока гость печатает: «1.» не должно превращаться в «1»
  const [numberText, setNumberText] = useState(
    typeof value === 'number' && Number.isFinite(value) ? String(value) : '',
  );

  return (
    <>
      <label htmlFor={id}>{title}</label>
      {question.type === 'TEXTAREA' ? (
        <textarea
          id={id}
          rows={4}
          value={typeof value === 'string' ? value : ''}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : question.type === 'NUMBER' ? (
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={numberText}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          onChange={(event) => {
            const text = event.target.value;
            setNumberText(text);
            const trimmed = text.trim();
            onChange(trimmed === '' ? undefined : Number(trimmed.replace(',', '.')));
          }}
        />
      ) : (
        <input
          id={id}
          type="text"
          value={typeof value === 'string' ? value : ''}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </>
  );
}
