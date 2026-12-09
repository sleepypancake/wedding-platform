import { isSolo, normalizeText, type Guest, type Household } from '@wedding/contracts';

// Правила названия семьи (familyName, soloHouseholdName, isSolo) общие с API — в @wedding/contracts

export const guestName = ({ firstName, lastName }: Pick<Guest, 'firstName' | 'lastName'>) =>
  [firstName, lastName].filter(Boolean).join(' ');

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

// семья показывается целиком, если совпала она сама или кто-то из гостей
export function searchHouseholds(households: Household[], search: string): Household[] {
  const needle = normalizeText(search);
  if (!needle) return households;

  return households.filter((household) =>
    // у одиночного гостя название семьи не видно, поэтому по нему не ищем
    [householdTitle(household), ...household.guests.map(guestName)].some((name) =>
      normalizeText(name).includes(needle),
    ),
  );
}

export function countGuests(households: Household[]) {
  const guests = households.flatMap((household) => household.guests);

  return { guests: guests.length, children: guests.filter((guest) => guest.isChild).length };
}
