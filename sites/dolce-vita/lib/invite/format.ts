import type { GuestInvitee } from '@wedding/contracts';

export const guestName = ({ firstName, lastName }: Pick<GuestInvitee, 'firstName' | 'lastName'>) =>
  [firstName, lastName].filter(Boolean).join(' ');

// Дата и время в часовом поясе гостя; сбой форматирования не должен ломать страницу
export function formatMoment(iso: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' }).format(
      new Date(iso),
    );
  } catch {
    return iso;
  }
}
