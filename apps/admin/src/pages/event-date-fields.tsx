/* eslint-disable react-refresh/only-export-components -- поля и их чтение неразделимы */
import { useState } from 'react';
import { NativeSelectField, TextField } from '@/components/fields';
import { instantToWallTime, timezoneOptions, wallTimeToInstant } from '@/lib/event-date';

export function EventDateFields({
  eventDate,
  timezone,
  error,
}: {
  eventDate: string | null;
  timezone: string;
  error?: string | undefined;
}) {
  const [zones] = useState(() => timezoneOptions(timezone));

  return (
    <>
      <TextField
        type="datetime-local"
        name="eventDate"
        label="Дата и время"
        defaultValue={eventDate ? instantToWallTime(eventDate, timezone) : ''}
        hint="По местному времени свадьбы. Можно заполнить позже"
        error={error}
      />
      <NativeSelectField name="timezone" label="Часовой пояс" defaultValue={timezone}>
        {zones.map((zone) => (
          <option key={zone} value={zone}>
            {zone}
          </option>
        ))}
      </NativeSelectField>
    </>
  );
}

// eventDate: null — поле пустое, undefined — введена не дата
export function readEventDate(form: HTMLFormElement) {
  const input = form.elements.namedItem('eventDate') as HTMLInputElement;
  const timezone = (form.elements.namedItem('timezone') as HTMLSelectElement).value;
  // недописанную дату браузер отдаёт пустой строкой, но помечает как неверную
  if (input.validity.badInput) return { eventDate: undefined, timezone };

  const eventDate = input.value ? (wallTimeToInstant(input.value, timezone) ?? undefined) : null;

  return { eventDate, timezone };
}
