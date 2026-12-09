import type { ImportRow } from '@wedding/contracts';
import { describe, expect, it } from 'vitest';
import { planImport, type ExistingHousehold } from '../src/modules/guests/guest-import-plan.js';

const languages = ['ru', 'en'];

let counter = 1;
const person = (firstName: string, lastName: string | null = null, plusOneAllowed = false) => ({
  firstName,
  lastName,
  plusOneAllowed,
});
const house = (name: string, guests: ReturnType<typeof person>[]): ExistingHousehold => ({
  id: `h-${counter++}`,
  name,
  contactEmail: null,
  contactPhone: null,
  locale: null,
  notes: null,
  guests,
});
const rows = (...data: Omit<ImportRow, 'row'>[]): ImportRow[] =>
  data.map((item, index) => ({ row: index + 2, ...item }));
const plan = (data: ImportRow[], existing: ExistingHousehold[] = []) =>
  planImport(data, { languages, existing });

describe('планирование импорта: семьи', () => {
  it('строки с одним названием семьи — одна семья в порядке строк', () => {
    const { households, report } = plan(
      rows(
        { household: 'Петровы', firstName: 'Иван' },
        { household: ' петровы ', firstName: 'Мария' },
        { household: 'Сидоровы', firstName: 'Олег' },
      ),
    );

    expect(households.map((item) => item.name)).toEqual(['Петровы', 'Сидоровы']);
    expect(households[0]!.guests.map((guest) => guest.firstName)).toEqual(['Иван', 'Мария']);
    expect(report).toMatchObject({ rows: 3, newHouseholds: 2, newGuests: 3 });
  });

  it('«ё» и «е» в названии семьи не различаются', () => {
    const { households } = plan(
      rows({ household: 'Ёлкины', firstName: 'А' }, { household: 'елкины', firstName: 'Б' }),
    );

    expect(households).toHaveLength(1);
  });

  it('без названия семьи — одиночный гость со своей семьёй по общему правилу', () => {
    const { households } = plan(
      rows(
        { firstName: 'Иван', lastName: 'Петров' },
        { firstName: 'Мария' },
        { household: '   ', firstName: 'Олег' },
      ),
    );

    expect(households.map((item) => item.name)).toEqual(['Иван Петров', 'Мария', 'Олег']);
    expect(households.every((item) => item.guests.length === 1)).toBe(true);
  });

  it('контакты и язык семьи — из первой строки, где они есть, расхождение — предупреждение', () => {
    const { households, report } = plan(
      rows(
        { household: 'Петровы', firstName: 'Иван' },
        { household: 'Петровы', firstName: 'Мария', phone: '+374 11 000001', locale: 'en' },
        {
          household: 'Петровы',
          firstName: 'Олег',
          phone: '+374 11 000002',
          email: 'test-user@example.test',
          householdNotes: 'стол у окна',
        },
      ),
    );

    expect(households[0]).toMatchObject({
      contactPhone: '+374 11 000001',
      contactEmail: 'test-user@example.test',
      locale: 'en',
      notes: 'стол у окна',
    });
    expect(report.warnings).toEqual([
      { row: 4, message: '«Телефон» отличается от строки 3, взято значение оттуда' },
    ]);
  });

  it('язык не из списка свадьбы — предупреждение, язык пустой', () => {
    const { households, report } = plan(rows({ firstName: 'Иван', locale: 'de' }));

    expect(households[0]!.locale).toBeNull();
    expect(report.warnings).toHaveLength(1);
    expect(report.newGuests).toBe(1);
  });
});

describe('планирование импорта: повторы', () => {
  it('гость с совпавшими семьёй, именем и фамилией — повтор', () => {
    const existing = [house('Петровы', [person('Иван', 'Петров')])];
    const { report, households, additions } = plan(
      rows({ household: 'петровы', firstName: 'иван', lastName: 'ПЕТРОВ' }),
      existing,
    );

    expect(report.duplicates).toEqual([{ row: 2, message: 'Такой гость уже есть в семье' }]);
    expect(report.newGuests).toBe(0);
    expect(households).toEqual([]);
    expect(additions).toEqual([]);
  });

  it('одиночный гость, уже внесённый, — повтор', () => {
    const existing = [house('Иван Петров', [person('Иван', 'Петров')])];
    const { report } = plan(rows({ firstName: 'Иван', lastName: 'Петров' }), existing);

    expect(report.duplicates).toHaveLength(1);
    expect(report.newHouseholds).toBe(0);
  });

  it('тёзка из семьи с другим названием не считается повтором одиночного гостя', () => {
    const existing = [house('Петровы', [person('Иван', 'Петров')])];
    const { report } = plan(rows({ firstName: 'Иван', lastName: 'Петров' }), existing);

    expect(report.duplicates).toEqual([]);
    expect(report.newHouseholds).toBe(1);
  });

  it('повтор внутри файла — один раз добавляется, остальные повторы', () => {
    const { report, households } = plan(
      rows(
        { household: 'Петровы', firstName: 'Иван' },
        { household: 'Петровы', firstName: 'Иван' },
        { firstName: 'Олег' },
        { firstName: 'Олег' },
      ),
    );

    expect(households).toHaveLength(2);
    expect(report.newGuests).toBe(2);
    expect(report.duplicates).toEqual([
      { row: 3, message: 'Повторяет строку 2' },
      { row: 5, message: 'Повторяет строку 4' },
    ]);
  });

  it('новая строка с названием существующей семьи добавляется в эту семью', () => {
    const existing = [house('Петровы', [person('Иван'), person('Мария')])];
    const { report, additions, households } = plan(
      rows(
        { household: 'Петровы', firstName: 'Олег' },
        { household: 'Петровы', firstName: 'Иван' },
      ),
      existing,
    );

    expect(households).toEqual([]);
    expect(additions).toEqual([
      {
        householdId: existing[0]!.id,
        clearsPlusOne: false,
        guests: [
          { firstName: 'Олег', lastName: null, isChild: false, plusOneAllowed: false, notes: null },
        ],
      },
    ]);
    expect(report).toMatchObject({ newGuests: 1, guestsInExistingHouseholds: 1, newHouseholds: 0 });
    expect(report.duplicates).toHaveLength(1);
  });

  it('при нескольких семьях с одним названием гость идёт в самую раннюю', () => {
    const first = house('Петровы', [person('Иван')]);
    const second = house('Петровы', [person('Мария')]);
    const { additions } = plan(rows({ household: 'Петровы', firstName: 'Олег' }), [first, second]);

    expect(additions[0]!.householdId).toBe(first.id);
  });

  it('контакты существующей семьи не меняются, об этом предупреждение', () => {
    const existing = [house('Петровы', [person('Иван')])];
    const { report } = plan(
      rows({ household: 'Петровы', firstName: 'Олег', phone: '+374 11 000001' }),
      existing,
    );

    expect(report.warnings).toHaveLength(1);
    expect(report.warnings[0]!.message).toContain('не меняются');
  });
});

describe('планирование импорта: «+1»', () => {
  it('у одиночного гостя «+1» сохраняется', () => {
    const { households } = plan(rows({ firstName: 'Иван', plusOne: 'да' }));

    expect(households[0]!.guests[0]!.plusOneAllowed).toBe(true);
  });

  it('в семье из нескольких человек «+1» снимается и это в отчёте', () => {
    const { households, report } = plan(
      rows(
        { household: 'Петровы', firstName: 'Иван', plusOne: 'да' },
        { household: 'Петровы', firstName: 'Мария' },
      ),
    );

    expect(households[0]!.guests.some((guest) => guest.plusOneAllowed)).toBe(false);
    expect(report.warnings).toEqual([
      { row: 2, message: '«+1» снят: в семье больше одного человека' },
    ]);
  });

  it('гость, добавленный в семью с одним человеком, снимает «+1» у внесённого', () => {
    const existing = [house('Иван', [person('Иван', null, true)])];
    const { additions, report } = plan(rows({ household: 'Иван', firstName: 'Мария' }), existing);

    expect(additions[0]!.clearsPlusOne).toBe(true);
    expect(report.warnings).toHaveLength(1);
  });

  it('гость, добавленный в пустую семью, сохраняет «+1»', () => {
    const existing = [house('Пустая', [])];
    const { additions } = plan(
      rows({ household: 'Пустая', firstName: 'Иван', plusOne: '+' }),
      existing,
    );

    expect(additions[0]!.guests[0]!.plusOneAllowed).toBe(true);
  });
});

describe('планирование импорта: ошибки и пределы', () => {
  it('строка с ошибкой не мешает остальным, пустые строки не считаются', () => {
    const { report } = plan(
      rows(
        { firstName: 'Иван' },
        {},
        { lastName: 'Без имени' },
        { firstName: 'Мария', isChild: 'дп' },
        { firstName: 'Олег' },
      ),
    );

    expect(report.rows).toBe(4);
    expect(report.newGuests).toBe(2);
    expect(report.errors.map((issue) => issue.row)).toEqual([4, 5]);
  });

  it('больше 1000 гостей с уже внесёнными — предел, добавить нельзя', () => {
    const existing = [
      house(
        'Большая',
        Array.from({ length: 999 }, (_, index) => person(`Гость${index}`)),
      ),
    ];
    const { report } = plan(rows({ firstName: 'А' }, { firstName: 'Б' }), existing);

    expect(report.limitMessage).toContain('Не больше 1000 гостей');
    expect(report.newGuests).toBe(2);
  });

  it('ровно 1000 гостей — можно', () => {
    const existing = [
      house(
        'Большая',
        Array.from({ length: 999 }, (_, index) => person(`Гость${index}`)),
      ),
    ];

    expect(plan(rows({ firstName: 'А' }), existing).report.limitMessage).toBeNull();
  });

  it('больше 1000 семей — предел семей', () => {
    const existing = Array.from({ length: 1000 }, (_, index) => house(`Семья${index}`, []));
    const { report } = plan(rows({ firstName: 'А' }), existing);

    expect(report.limitMessage).toContain('Не больше 1000 семей');
  });
});
