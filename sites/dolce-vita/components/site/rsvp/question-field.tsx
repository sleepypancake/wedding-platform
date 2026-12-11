import { useId, useState, type ReactNode } from 'react';
import type { AnswerValue, GuestQuestion } from '@wedding/contracts';
import { pickText } from '@wedding/site-kit';
import type { RsvpUi } from '@/content/ui';

// Вопрос анкеты в стиле кадра «07 · RSVP»: один вариант — выпадающий список с подсказкой из
// вариантов под ним, текст — поле, длинный текст — многострочное поле, «да/нет» — две кнопки
// как у присутствия, несколько вариантов — флажки.
export interface QuestionFieldProps {
  question: GuestQuestion;
  // кому задан вопрос; null — семье целиком
  guestName: string | null;
  value: AnswerValue | undefined;
  error: string | undefined;
  locale: string;
  main: string;
  ui: RsvpUi;
  onChange: (value: AnswerValue | undefined) => void;
}

export function QuestionField(props: QuestionFieldProps) {
  const { question, guestName, error, locale, main, ui } = props;
  const errorId = useId();
  const label = pickText(question.label, locale, main);

  const title = (
    <>
      {label}
      {question.isRequired ? null : <span className="rsvp-hint"> {ui.optional}</span>}
      {guestName ? <span className="rsvp-for">{ui.forGuest(guestName)}</span> : null}
    </>
  );
  const described = error ? errorId : undefined;
  const message = error ? (
    <p id={errorId} className="rsvp-error">
      {error}
    </p>
  ) : null;

  switch (question.type) {
    case 'TEXT':
    case 'TEXTAREA':
    case 'NUMBER':
    case 'SINGLE_CHOICE':
      return (
        <div className="rsvp-field">
          <Control {...props} title={title} describedBy={described} />
          {message}
        </div>
      );
    case 'BOOLEAN':
      return (
        <fieldset className="rsvp-field" aria-describedby={described}>
          <legend className="rsvp-label">{title}</legend>
          <div className="rsvp-choices">
            <Choice
              type="radio"
              checked={props.value === true}
              label={ui.yes}
              onChange={() => props.onChange(true)}
            />
            <Choice
              type="radio"
              checked={props.value === false}
              label={ui.no}
              onChange={() => props.onChange(false)}
            />
          </div>
          {message}
        </fieldset>
      );
    case 'MULTIPLE_CHOICE': {
      const chosen = Array.isArray(props.value) ? props.value : [];
      return (
        <fieldset className="rsvp-field" aria-describedby={described}>
          <legend className="rsvp-label">{title}</legend>
          <div className="rsvp-checks">
            {question.options.map((option) => (
              <label key={option.value} className="rsvp-check">
                <input
                  type="checkbox"
                  checked={chosen.includes(option.value)}
                  onChange={(event) =>
                    props.onChange(
                      event.target.checked
                        ? [...chosen, option.value]
                        : chosen.filter((item) => item !== option.value),
                    )
                  }
                />
                <span>{pickText(option.label, locale, main)}</span>
              </label>
            ))}
          </div>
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
    <label className="rsvp-choice">
      <input type={type} checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

function Control({
  question,
  value,
  onChange,
  locale,
  main,
  ui,
  title,
  describedBy,
}: QuestionFieldProps & { title: ReactNode; describedBy: string | undefined }) {
  const id = useId();
  const hintId = useId();
  const invalid = describedBy !== undefined;

  // число хранится текстом, пока гость печатает: «1.» не должно превращаться в «1»
  const [numberText, setNumberText] = useState(
    typeof value === 'number' && Number.isFinite(value) ? String(value) : '',
  );

  const labelEl = (
    <label htmlFor={id} className="rsvp-label">
      {title}
    </label>
  );

  if (question.type === 'SINGLE_CHOICE') {
    const options = question.options.map((option) => ({
      value: option.value,
      label: pickText(option.label, locale, main),
    }));
    return (
      <>
        {labelEl}
        <select
          id={id}
          className="rsvp-input rsvp-select"
          value={typeof value === 'string' ? value : ''}
          aria-invalid={invalid}
          aria-describedby={[describedBy, hintId].filter(Boolean).join(' ')}
          onChange={(event) => onChange(event.target.value || undefined)}
        >
          {/* пустой вариант: ответа ещё нет; у необязательного вопроса ответ можно убрать */}
          <option value="">{ui.chooseOption}</option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <p id={hintId} className="rsvp-options">
          {options.map((option) => option.label).join(' · ')}
        </p>
      </>
    );
  }

  if (question.type === 'TEXTAREA') {
    return (
      <>
        {labelEl}
        <textarea
          id={id}
          className="rsvp-input rsvp-textarea"
          rows={3}
          value={typeof value === 'string' ? value : ''}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
        />
      </>
    );
  }

  if (question.type === 'NUMBER') {
    return (
      <>
        {labelEl}
        <input
          id={id}
          type="text"
          inputMode="decimal"
          className="rsvp-input"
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
      </>
    );
  }

  return (
    <>
      {labelEl}
      <input
        id={id}
        type="text"
        className="rsvp-input"
        value={typeof value === 'string' ? value : ''}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
      />
    </>
  );
}
