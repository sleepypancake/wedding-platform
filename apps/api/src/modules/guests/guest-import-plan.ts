import {
  GUESTS_PER_WEDDING_LIMIT,
  HOUSEHOLDS_PER_WEDDING_LIMIT,
  normalizeText,
  parseImportRow,
  soloHouseholdName,
  type GuestImportReport,
  type ImportIssue,
  type ImportRow,
  type ParsedImportRow,
} from '@wedding/contracts';

// Правила ADR-02 и ADR-03 без доступа к базе: что добавится, что повтор, что ошибка.
// Предпросмотр и применение вызывают одну и ту же функцию на одних и тех же данных.

export interface ExistingHousehold {
  id: string;
  name: string;
  contactEmail: string | null;
  contactPhone: string | null;
  locale: string | null;
  notes: string | null;
  guests: { firstName: string; lastName: string | null; plusOneAllowed: boolean }[];
}

export interface PlannedGuest {
  firstName: string;
  lastName: string | null;
  isChild: boolean;
  plusOneAllowed: boolean;
  notes: string | null;
}

export interface PlannedHousehold {
  name: string;
  contactEmail: string | null;
  contactPhone: string | null;
  notes: string | null;
  locale: string | null;
  guests: PlannedGuest[];
}

export interface PlannedAddition {
  householdId: string;
  guests: PlannedGuest[];
  // «+1» снимается у уже внесённого гостя, который перестаёт быть в семье один
  clearsPlusOne: boolean;
}

export interface ImportPlan {
  report: GuestImportReport;
  households: PlannedHousehold[];
  additions: PlannedAddition[];
}

export interface PlanContext {
  languages: readonly string[];
  existing: readonly ExistingHousehold[];
}

interface DraftGuest extends PlannedGuest {
  row: number;
  key: string;
}

interface Draft {
  household: PlannedHousehold;
  guests: DraftGuest[];
  // из какой строки взято значение (для сообщения о расхождении)
  source: Partial<Record<'contactEmail' | 'contactPhone' | 'locale' | 'notes', number>>;
}

const personKey = (guest: { firstName: string; lastName: string | null }) =>
  `${normalizeText(guest.firstName)}\u0000${normalizeText(guest.lastName ?? '')}`;

const toPlanned = ({ firstName, lastName, isChild, plusOneAllowed, notes }: DraftGuest) => ({
  firstName,
  lastName,
  isChild,
  plusOneAllowed,
  notes,
});

const FAMILY_FIELDS = [
  ['contactEmail', 'email', 'Email'],
  ['contactPhone', 'phone', 'Телефон'],
  ['locale', 'locale', 'Язык'],
  ['notes', 'householdNotes', 'Заметки семьи'],
] as const;

const same = (a: string | null, b: string | null) =>
  normalizeText(a ?? '') === normalizeText(b ?? '');

export function planImport(rows: readonly ImportRow[], context: PlanContext): ImportPlan {
  const errors: ImportIssue[] = [];
  const warnings: ImportIssue[] = [];
  const duplicates: ImportIssue[] = [];
  let counted = 0;

  const existingByName = new Map<string, ExistingHousehold[]>();
  for (const household of context.existing) {
    const key = normalizeText(household.name);
    existingByName.set(key, [...(existingByName.get(key) ?? []), household]);
  }

  // ключ семьи → черновик новой семьи; одиночные гости — по одному на человека
  const drafts = new Map<string, Draft>();
  const additions = new Map<string, { household: ExistingHousehold; guests: DraftGuest[] }>();

  for (const input of rows) {
    const check = parseImportRow(input, context.languages);
    if (check.kind === 'empty') continue;
    counted += 1;

    if (check.kind === 'invalid') {
      for (const message of check.errors) errors.push({ row: input.row, message });
      continue;
    }
    for (const message of check.warnings) warnings.push({ row: input.row, message });

    const value = check.value;
    const guest: DraftGuest = {
      row: value.row,
      key: personKey(value),
      firstName: value.firstName,
      lastName: value.lastName,
      isChild: value.isChild,
      plusOneAllowed: value.plusOne,
      notes: value.guestNotes,
    };

    if (value.household === null) {
      placeSolo(value, guest);
    } else {
      placeInFamily(value, value.household, guest);
    }
  }

  function placeSolo(value: ParsedImportRow, guest: DraftGuest) {
    const name = soloHouseholdName(value);
    const existing = existingByName.get(normalizeText(name)) ?? [];
    if (
      existing.some((household) => household.guests.some((item) => personKey(item) === guest.key))
    ) {
      duplicates.push({ row: value.row, message: 'Такой гость уже есть в списке' });
      return;
    }

    const key = `solo\u0000${guest.key}`;
    const earlier = drafts.get(key);
    if (earlier) {
      duplicates.push({ row: value.row, message: `Повторяет строку ${earlier.guests[0]!.row}` });
      return;
    }
    drafts.set(key, {
      household: {
        name,
        contactEmail: value.email,
        contactPhone: value.phone,
        notes: value.householdNotes,
        locale: value.locale,
        guests: [],
      },
      guests: [guest],
      source: {},
    });
  }

  function placeInFamily(value: ParsedImportRow, name: string, guest: DraftGuest) {
    const key = normalizeText(name);
    const matches = existingByName.get(key) ?? [];

    if (
      matches.some((household) => household.guests.some((item) => personKey(item) === guest.key))
    ) {
      duplicates.push({ row: value.row, message: 'Такой гость уже есть в семье' });
      return;
    }

    const [target] = matches;
    if (target) {
      const group = additions.get(target.id) ?? { household: target, guests: [] };
      additions.set(target.id, group);

      const earlier = group.guests.find((item) => item.key === guest.key);
      if (earlier) {
        duplicates.push({ row: value.row, message: `Повторяет строку ${earlier.row}` });
        return;
      }
      group.guests.push(guest);

      const changed = FAMILY_FIELDS.some(([field, source]) => {
        const given = value[source];
        return given !== null && !same(given, target[field]);
      });
      if (changed) {
        warnings.push({
          row: value.row,
          message:
            'Семья уже внесена: её контакты, язык и заметки не меняются, импорт только добавляет',
        });
      }
      return;
    }

    let draft = drafts.get(key);
    if (!draft) {
      draft = {
        household: {
          name,
          contactEmail: null,
          contactPhone: null,
          notes: null,
          locale: null,
          guests: [],
        },
        guests: [],
        source: {},
      };
      drafts.set(key, draft);
    }

    const earlier = draft.guests.find((item) => item.key === guest.key);
    if (earlier) {
      duplicates.push({ row: value.row, message: `Повторяет строку ${earlier.row}` });
      return;
    }
    draft.guests.push(guest);

    // контакты и язык семьи — из первой строки, где они есть; расхождения — предупреждение
    for (const [field, source, label] of FAMILY_FIELDS) {
      const given = value[source];
      if (given === null) continue;
      const current = draft.household[field];
      if (current === null) {
        draft.household[field] = given;
        draft.source[field] = value.row;
      } else if (!same(current, given)) {
        warnings.push({
          row: value.row,
          message: `«${label}» отличается от строки ${draft.source[field]}, взято значение оттуда`,
        });
      }
    }
  }

  // «+1» бывает только у гостя, который в семье один (общее правило гостей)
  const households: PlannedHousehold[] = [];
  for (const draft of drafts.values()) {
    const many = draft.guests.length > 1;
    for (const guest of draft.guests) {
      if (many && guest.plusOneAllowed) {
        guest.plusOneAllowed = false;
        warnings.push({
          row: guest.row,
          message: '«+1» снят: в семье больше одного человека',
        });
      }
    }
    households.push({
      ...draft.household,
      guests: draft.guests.map(toPlanned),
    });
  }

  const planned: PlannedAddition[] = [];
  for (const { household, guests } of additions.values()) {
    const first = guests[0]!;
    const sole = household.guests.length === 1 ? household.guests[0] : undefined;
    // в семье станет больше одного человека
    const crowded = household.guests.length + guests.length > 1;
    if (crowded) {
      for (const guest of guests) {
        if (!guest.plusOneAllowed) continue;
        guest.plusOneAllowed = false;
        warnings.push({ row: guest.row, message: '«+1» снят: в семье больше одного человека' });
      }
    }
    const clearsPlusOne = sole?.plusOneAllowed === true;
    if (clearsPlusOne) {
      warnings.push({
        row: first.row,
        message: `У гостя семьи «${household.name}» будет снят «+1»: в семье станет больше одного человека`,
      });
    }
    planned.push({
      householdId: household.id,
      clearsPlusOne,
      guests: guests.map(toPlanned),
    });
  }

  const addedToExisting = planned.reduce((sum, item) => sum + item.guests.length, 0);
  const newGuests = households.reduce((sum, item) => sum + item.guests.length, 0) + addedToExisting;
  const existingGuests = context.existing.reduce((sum, item) => sum + item.guests.length, 0);

  let limitMessage: string | null = null;
  if (existingGuests + newGuests > GUESTS_PER_WEDDING_LIMIT) {
    limitMessage = `Не больше ${GUESTS_PER_WEDDING_LIMIT} гостей на свадьбу: внесено ${existingGuests}, из файла добавилось бы ещё ${newGuests}`;
  } else if (context.existing.length + households.length > HOUSEHOLDS_PER_WEDDING_LIMIT) {
    limitMessage = `Не больше ${HOUSEHOLDS_PER_WEDDING_LIMIT} семей на свадьбу: внесено ${context.existing.length}, из файла добавилось бы ещё ${households.length}`;
  }

  const byRow = (a: ImportIssue, b: ImportIssue) => a.row - b.row;

  return {
    households,
    additions: planned,
    report: {
      rows: counted,
      newHouseholds: households.length,
      newGuests,
      guestsInExistingHouseholds: addedToExisting,
      duplicates: duplicates.sort(byRow),
      errors: errors.sort(byRow),
      warnings: warnings.sort(byRow),
      limitMessage,
    },
  };
}
