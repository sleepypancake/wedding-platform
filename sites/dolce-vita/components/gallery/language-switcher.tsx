import { LOCALE_NAMES, isSiteLocale } from '@/lib/gallery/messages';

export function LanguageSwitcher({
  label,
  locales,
  current,
  onChange,
}: {
  label: string;
  locales: readonly string[];
  current: string;
  onChange: (locale: string) => void;
}) {
  if (locales.length < 2) return null;

  return (
    <div className="invite-languages" role="group" aria-label={label}>
      {locales.filter(isSiteLocale).map((locale) => (
        <button
          key={locale}
          type="button"
          lang={locale}
          aria-pressed={locale === current}
          onClick={() => onChange(locale)}
        >
          {LOCALE_NAMES[locale]}
        </button>
      ))}
    </div>
  );
}
