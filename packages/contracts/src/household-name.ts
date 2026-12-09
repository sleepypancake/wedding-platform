import { HOUSEHOLD_NAME_MAX_LENGTH } from './guests.js';

// Правила названия семьи общие для админки и API: импорт гостей называет семьи так же,
// как это делает админка при ручном добавлении (ADR-03 гостей, ADR-02 импорта).

interface Person {
  firstName: string;
  lastName?: string | null;
}

// одиночный гость — семья из одного человека с его именем (ADR-03 гостей)
export const soloHouseholdName = (guest: Person) =>
  [guest.firstName, guest.lastName].filter(Boolean).join(' ').slice(0, HOUSEHOLD_NAME_MAX_LENGTH);

// название семьи, если его не вписали: «Михаил & Анна»; одного человека — имя и фамилия
export function familyName(guests: Person[]) {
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
export function isSolo({ name, guests }: { name: string; guests: Person[] }): boolean {
  const [guest] = guests;
  if (guests.length !== 1 || !guest) return false;

  return name === soloHouseholdName(guest) || name.split(' & ').includes(guest.firstName);
}

// Для сравнения и поиска: без учёта регистра, лишних пробелов и «ё/е»
export const normalizeText = (text: string) =>
  text.trim().replaceAll(/\s+/g, ' ').toLowerCase().replaceAll('ё', 'е');
