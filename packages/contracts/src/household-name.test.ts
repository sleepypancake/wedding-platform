import { describe, expect, it } from 'vitest';
import { HOUSEHOLD_NAME_MAX_LENGTH } from './guests.js';
import { familyName, isSolo, normalizeText, soloHouseholdName } from './household-name.js';

describe('название семьи', () => {
  it('одиночный гость называется по имени и фамилии', () => {
    expect(soloHouseholdName({ firstName: 'Иван', lastName: 'Петров' })).toBe('Иван Петров');
    expect(soloHouseholdName({ firstName: 'Иван', lastName: null })).toBe('Иван');
  });

  it('название не длиннее предела', () => {
    const name = soloHouseholdName({ firstName: 'и'.repeat(HOUSEHOLD_NAME_MAX_LENGTH + 5) });

    expect(name).toHaveLength(HOUSEHOLD_NAME_MAX_LENGTH);
  });

  it('семья без названия — имена через «&», один человек — имя и фамилия', () => {
    expect(familyName([{ firstName: 'Михаил' }, { firstName: ' Анна ' }])).toBe('Михаил & Анна');
    expect(familyName([{ firstName: ' Иван ', lastName: ' Петров ' }])).toBe('Иван Петров');
    expect(familyName([{ firstName: ' ' }, { firstName: 'Анна' }])).toBe('Анна');
    expect(familyName([])).toBe('');
  });

  it('одиночный гость — семья из одного человека с его именем', () => {
    const guest = { firstName: 'Иван', lastName: 'Петров' };

    expect(isSolo({ name: 'Иван Петров', guests: [guest] })).toBe(true);
    expect(isSolo({ name: 'Иван & Мария', guests: [guest] })).toBe(true);
    expect(isSolo({ name: 'Петровы', guests: [guest] })).toBe(false);
    expect(isSolo({ name: 'Иван Петров', guests: [guest, { firstName: 'Мария' }] })).toBe(false);
    expect(isSolo({ name: 'Иван Петров', guests: [] })).toBe(false);
  });

  it('при сравнении не различаются регистр, пробелы и «ё/е»', () => {
    expect(normalizeText('  ЁЛКИНЫ   Семья ')).toBe('елкины семья');
  });
});
