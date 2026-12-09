import type { ChangeEvent } from 'react';
import { NativeSelectField } from '@/components/fields';
import { languageName } from '@/lib/languages';

// Язык приглашения семьи (ADR-05): пусто — как у свадьбы, то есть основной язык сайта
export function FamilyLanguageField({
  languages,
  value,
  defaultValue,
  label = 'Язык приглашения',
  ariaLabel,
  hint = 'Ссылка откроется на этом языке; гость может переключить язык сам',
  disabled,
  onChange,
}: {
  languages: string[];
  value?: string;
  defaultValue?: string;
  label?: string;
  ariaLabel?: string;
  hint?: string | undefined;
  disabled?: boolean;
  onChange?: (event: ChangeEvent<HTMLSelectElement>) => void;
}) {
  const [main] = languages;

  return (
    <NativeSelectField
      name="locale"
      label={label}
      aria-label={ariaLabel}
      disabled={disabled}
      {...(value === undefined ? { defaultValue } : { value, onChange })}
      hint={hint}
    >
      <option value="">Как у свадьбы{main ? `: ${languageName(main)}` : ''}</option>
      {languages.map((code) => (
        <option key={code} value={code}>
          {languageName(code)}
        </option>
      ))}
    </NativeSelectField>
  );
}
