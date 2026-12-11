import { useEffect, useRef } from 'react';
import type { GuestInvitation } from '@wedding/contracts';
import { pickText } from '@wedding/site-kit';
import type { RsvpUi } from '@/content/ui';
import { formatMoment, guestName } from '@/lib/invite/format';

// Сохранённый ответ семьи: читается, а пока срок не вышел — правится («Изменить»)
export function SavedView({
  invitation,
  locale,
  ui,
  announce,
  onEdit,
}: {
  invitation: GuestInvitation;
  locale: string;
  ui: RsvpUi;
  // фокус на заголовок, когда гость только что отправил ответ
  announce: boolean;
  onEdit: (() => void) | null;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const response = invitation.response;
  const main = invitation.languages[0] ?? locale;

  useEffect(() => {
    if (announce) headingRef.current?.focus();
  }, [announce]);

  if (!response) return null;

  // ответы на вопросы — подписями на языке гостя
  const answerText = (questionId: string, guestId: string | null): string | null => {
    const question = invitation.questions.find(({ id }) => id === questionId);
    const answer = response.answers.find(
      (item) => item.questionId === questionId && item.guestId === guestId,
    );
    if (!question || !answer) return null;
    const option = (value: string) =>
      pickText(question.options.find((item) => item.value === value)?.label ?? {}, locale, main) ||
      value;
    const { value } = answer;
    if (typeof value === 'boolean') return value ? ui.yes : ui.no;
    if (Array.isArray(value)) return value.map(option).join(', ');
    if (question.type === 'SINGLE_CHOICE' && typeof value === 'string') return option(value);
    return String(value);
  };

  const householdAnswers = invitation.questions
    .filter(({ scope }) => scope === 'HOUSEHOLD')
    .map((question) => ({ question, text: answerText(question.id, null) }))
    .filter((item): item is { question: typeof item.question; text: string } => !!item.text);

  return (
    <section className="rsvp-saved" aria-labelledby="rsvp-saved-title">
      <h3 id="rsvp-saved-title" ref={headingRef} tabIndex={-1} className="rsvp-saved-title">
        {ui.savedTitle}
      </h3>
      <p className="rsvp-hint">{ui.savedText(formatMoment(response.submittedAt, locale))}</p>
      <ul className="rsvp-saved-list">
        {invitation.guests.map((guest) => {
          const item = response.guests.find(({ guestId }) => guestId === guest.id);
          if (!item) return null;
          const details = invitation.questions
            .filter(({ scope }) => scope === 'GUEST')
            .map((question) => {
              const text = answerText(question.id, guest.id);
              return text ? `${pickText(question.label, locale, main)}: ${text}` : null;
            })
            .filter(Boolean);
          return (
            <li key={guest.id}>
              <span className="rsvp-saved-name">{guestName(guest)}</span>
              <span>{item.attendance === 'ACCEPTED' ? ui.attending : ui.notAttending}</span>
              {item.plusOne ? <span>{ui.savedPlusOne(item.plusOneName)}</span> : null}
              {details.length > 0 ? <span className="rsvp-hint">{details.join(' · ')}</span> : null}
            </li>
          );
        })}
        {householdAnswers.map(({ question, text }) => (
          <li key={question.id}>
            <span className="rsvp-saved-name">{pickText(question.label, locale, main)}</span>
            <span>{text}</span>
          </li>
        ))}
      </ul>
      {onEdit ? (
        <button type="button" className="rsvp-button" onClick={onEdit}>
          {ui.edit}
        </button>
      ) : null}
    </section>
  );
}
