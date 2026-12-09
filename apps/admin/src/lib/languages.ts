// Языки сайта: код хранится в настройках, человеку показывается название

export function languageName(code: string): string {
  try {
    const name = new Intl.DisplayNames(['ru'], { type: 'language' }).of(code);
    if (name && name !== code) return `${name.charAt(0).toUpperCase()}${name.slice(1)} (${code})`;
  } catch {
    // неизвестный браузеру код показывается как есть
  }
  return code;
}

// «ru, en» → ['ru', 'en']; запятые, пробелы и точки с запятой равноправны
export function parseLanguages(text: string): string[] {
  return text
    .split(/[\s,;]+/)
    .map((code) => code.trim().toLowerCase())
    .filter(Boolean);
}

export const formatLanguages = (languages: string[]) =>
  languages
    .map((code, index) => `${languageName(code)}${index === 0 ? ' — основной' : ''}`)
    .join(', ');
