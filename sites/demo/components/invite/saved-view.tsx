import { useEffect, useRef } from 'react';
import type { GuestInvitation } from '@wedding/contracts';
import { guestName, formatMoment } from '@/lib/invite/format';
import type { Messages } from '@/lib/invite/messages';

// Сохранённый ответ: читается, а пока срок не вышел — правится
export function SavedView({
  invitation,
  locale,
  messages,
  announce,
  onEdit,
}: {
  invitation: GuestInvitation;
  locale: string;
  messages: Messages;
  // фокус на заголовок, когда гость только что отправил ответ
  announce: boolean;
  onEdit: (() => void) | null;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const response = invitation.response;

  useEffect(() => {
    if (announce) headingRef.current?.focus();
  }, [announce]);

  if (!response) return null;

  return (
    <section className="invite-saved" aria-labelledby="invite-saved-title">
      <h2 id="invite-saved-title" ref={headingRef} tabIndex={-1}>
        {messages.savedTitle}
      </h2>
      <p>{messages.savedText(formatMoment(response.submittedAt, locale))}</p>
      <ul>
        {invitation.guests.map((guest) => {
          const item = response.guests.find(({ guestId }) => guestId === guest.id);
          if (!item) return null;
          return (
            <li key={guest.id}>
              <strong>{guestName(guest)}</strong>:{' '}
              {item.attendance === 'ACCEPTED' ? messages.attending : messages.notAttending}
              {item.plusOne ? `, ${messages.savedPlusOne(item.plusOneName)}` : ''}
            </li>
          );
        })}
      </ul>
      {onEdit ? (
        <button type="button" className="invite-button" onClick={onEdit}>
          {messages.edit}
        </button>
      ) : null}
    </section>
  );
}
