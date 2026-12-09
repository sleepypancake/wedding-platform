import { HOUSEHOLD_NAME_MAX_LENGTH, type Guest, type Household } from '@wedding/contracts';

export const guestName = ({ firstName, lastName }: Pick<Guest, 'firstName' | 'lastName'>) =>
  [firstName, lastName].filter(Boolean).join(' ');

// одиночный гость — семья из одного человека с его именем (ADR-03 гостей)
export const soloHouseholdName = (guest: { firstName: string; lastName?: string | null }) =>
  [guest.firstName, guest.lastName].filter(Boolean).join(' ').slice(0, HOUSEHOLD_NAME_MAX_LENGTH);

// название семьи, если его не вписали: «Михаил & Анна»; одного человека — имя и фамилия
export function familyName(guests: { firstName: string; lastName?: string | null }[]) {
  const named = guests.filter(({ firstName }) => firstName.trim());
  const [only] = named;
  if (named.length === 1 && only) {
    return soloHouseholdName({
      firstName: only.firstName.trim(),
      lastName: only.lastName?.trim() ?? null,
    });
  }

  return named
    .map(({ firstName }) => firstName.trim())
    .join(' & ')
    .slice(0, HOUSEHOLD_NAME_MAX_LENGTH);
}

// Одиночный гость показывается без семьи: он в ней один, и название взято из имён.
// Семья, названная по-своему, остаётся семьёй, даже когда в ней один человек.
export function isSolo({ name, guests }: Household): boolean {
  const [guest] = guests;
  if (guests.length !== 1 || !guest) return false;

  return name === soloHouseholdName(guest) || name.split(' & ').includes(guest.firstName);
}

// как называть семью в списках: у одиночного гостя — его имя
export const householdTitle = (household: Household) => {
  const [guest] = household.guests;
  return isSolo(household) && guest ? guestName(guest) : household.name;
};

// у одиночного гостя заметки его и семьи — одно целое; уже перенесённая не повторяется
export function soloNotes({ notes, guests }: Household): string {
  const own = guests[0]?.notes ?? '';
  if (!notes || own.includes(notes)) return own;

  return own ? `${own}\n${notes}` : notes;
}

// ё и е при поиске не различаются
const normalize = (text: string) => text.trim().toLowerCase().replaceAll('ё', 'е');

// семья показывается целиком, если совпала она сама или кто-то из гостей
export function searchHouseholds(households: Household[], search: string): Household[] {
  const needle = normalize(search);
  if (!needle) return households;

  return households.filter((household) =>
    // у одиночного гостя название семьи не видно, поэтому по нему не ищем
    [householdTitle(household), ...household.guests.map(guestName)].some((name) =>
      normalize(name).includes(needle),
    ),
  );
}

export function countGuests(households: Household[]) {
  const guests = households.flatMap((household) => household.guests);

  return { guests: guests.length, children: guests.filter((guest) => guest.isChild).length };
}
