import { safeGet, safeSet, type StorageLike } from './storage.js';

export const LOCALE_STORAGE_KEY = 'wedding-invitation-locale';

const normalize = (tag: string) => tag.trim().toLowerCase().replaceAll('_', '-');

// Язык из списка поддерживаемых: «en-US» подходит к «en». undefined — подходящего нет.
export function matchLocale(
  tag: string | null | undefined,
  supported: readonly string[],
): string | undefined {
  if (!tag) return undefined;
  const wanted = normalize(tag);
  const exact = supported.find((locale) => normalize(locale) === wanted);
  if (exact) return exact;

  const base = wanted.split('-')[0];
  return supported.find((locale) => normalize(locale) === base);
}

export interface NavigatorLike {
  languages?: readonly string[] | null;
  language?: string | null;
}

// Языки браузера по предпочтению; пустой список и отсутствие navigator — не ошибка
export function browserLanguages(navigator: NavigatorLike | null | undefined): string[] {
  const list = navigator?.languages?.length
    ? [...navigator.languages]
    : navigator?.language
      ? [navigator.language]
      : [];
  return list.filter((tag): tag is string => typeof tag === 'string' && tag.length > 0);
}

export const readChosenLocale = (storage: StorageLike | null | undefined) =>
  safeGet(storage, LOCALE_STORAGE_KEY);

export const saveChosenLocale = (storage: StorageLike | null | undefined, locale: string) =>
  safeSet(storage, LOCALE_STORAGE_KEY, locale);

export interface LocaleChoice {
  // языки, которые умеет сайт; первый — запасной, если fallback не подошёл
  supported: readonly string[];
  // 1. язык, выбранный гостем переключателем на этом устройстве
  chosen?: string | null;
  // 2. язык из ссылки
  fromLink?: string | null;
  // 3. языки браузера
  browser?: readonly string[];
  // 4. основной язык свадьбы
  fallback?: string | null;
}

// Цепочка выбора языка (ADR-05): берётся первый подходящий из языков сайта; любой
// неподходящий или отсутствующий шаг просто пропускается.
export function pickLocale({
  supported,
  chosen,
  fromLink,
  browser = [],
  fallback,
}: LocaleChoice): string {
  const candidates = [chosen, fromLink, ...browser, fallback];
  for (const candidate of candidates) {
    const match = matchLocale(candidate, supported);
    if (match) return match;
  }
  return supported[0] ?? 'ru';
}

// Текст по языкам (ADR-04): язык гостя, иначе основной язык свадьбы, иначе любой имеющийся
export function pickText(
  text: Readonly<Record<string, string>>,
  locale: string,
  main?: string | null,
): string {
  const keys = Object.keys(text);
  const wanted = matchLocale(locale, keys);
  const primary = matchLocale(main, keys);
  const key = wanted ?? primary ?? keys.find((candidate) => text[candidate]);

  return (key && text[key]) || '';
}
