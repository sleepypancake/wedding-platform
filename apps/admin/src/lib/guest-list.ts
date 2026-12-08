import { HOUSEHOLD_NAME_MAX_LENGTH, type Guest, type Household } from '@wedding/contracts';

export const guestName = ({ firstName, lastName }: Pick<Guest, 'firstName' | 'lastName'>) =>
  [firstName, lastName].filter(Boolean).join(' ');

// одиночный гость — семья из одного человека с его именем (ADR-03 гостей)
export const soloHouseholdName = (guest: { firstName: string; lastName?: string | null }) =>
  [guest.firstName, guest.lastName].filter(Boolean).join(' ').slice(0, HOUSEHOLD_NAME_MAX_LENGTH);

// название семьи, если его не вписали: «Михаил & Анна»
export const familyName = (guests: { firstName: string }[]) =>
  guests
    .map(({ firstName }) => firstName.trim())
    .filter(Boolean)
    .join(' & ')
    .slice(0, HOUSEHOLD_NAME_MAX_LENGTH);

// ё и е при поиске не различаются
const normalize = (text: string) => text.trim().toLowerCase().replaceAll('ё', 'е');

// семья показывается целиком, если совпала она сама или кто-то из гостей
export function searchHouseholds(households: Household[], search: string): Household[] {
  const needle = normalize(search);
  if (!needle) return households;

  return households.filter((household) =>
    [household.name, ...household.guests.map(guestName)].some((name) =>
      normalize(name).includes(needle),
    ),
  );
}

export function countGuests(households: Household[]) {
  const guests = households.flatMap((household) => household.guests);

  return { guests: guests.length, children: guests.filter((guest) => guest.isChild).length };
}
