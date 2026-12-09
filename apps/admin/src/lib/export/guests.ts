import { IMPORT_FIELDS, isSolo, type Household, type ImportField } from '@wedding/contracts';
import { FIELD_LABELS } from '@/lib/guest-import/columns';
import { buildCsv, buildXlsx, type Cells, type FileFormat } from '@/lib/table-file';

// Выгрузка гостей (ADR-04): по строке на человека, колонки и их названия те же, что у импорта,
// поэтому выгруженный файл можно загрузить в другую свадьбу. Ссылок приглашений здесь нет.

const YES = 'да';

export function guestRows(households: Household[]): Cells {
  const header = IMPORT_FIELDS.map((field) => FIELD_LABELS[field]);
  const rows = households.flatMap((household) => {
    // у одиночного гостя названия семьи в файле нет, как и в списке
    const family = isSolo(household) ? '' : household.name;

    return household.guests.map((guest) => {
      const cells: Record<ImportField, string> = {
        household: family,
        firstName: guest.firstName,
        lastName: guest.lastName ?? '',
        isChild: guest.isChild ? YES : '',
        plusOne: guest.plusOneAllowed ? YES : '',
        email: household.contactEmail ?? '',
        phone: household.contactPhone ?? '',
        locale: household.locale ?? '',
        guestNotes: guest.notes ?? '',
        householdNotes: household.notes ?? '',
      };
      return IMPORT_FIELDS.map((field) => cells[field]);
    });
  });

  return [header, ...rows];
}

const WIDTHS = [18, 14, 16, 10, 6, 26, 20, 8, 28, 24];

export function buildGuestsFile(households: Household[], format: FileFormat): Promise<Blob> | Blob {
  const rows = guestRows(households);

  return format === 'csv' ? buildCsv(rows) : buildXlsx([{ name: 'Гости', rows, widths: WIDTHS }]);
}
