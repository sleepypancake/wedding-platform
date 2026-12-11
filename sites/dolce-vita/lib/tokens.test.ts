// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(import.meta.dirname, '..', 'app', 'tokens.css'), 'utf8');

function token(name: string): string {
  const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css);
  if (!match) throw new Error(`в tokens.css нет цвета --${name}`);
  return match[1]!;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const value = parseInt(hex.slice(i, i + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}

interface Pair {
  name: string;
  text: string;
  background: string;
  // крупный текст (от 24 px, или от 18,66 px жирным) — порог 3 : 1
  large?: boolean;
}

// Все пары «текст на фоне», которые есть на странице (значения макета)
const PAIRS: Pair[] = [
  { name: 'заголовки на фоне страницы', text: 'c-heading', background: 'c-page', large: true },
  { name: 'надписи eyebrow и основной текст', text: 'c-text', background: 'c-page' },
  { name: 'описания событий', text: 'c-text-soft', background: 'c-page' },
  { name: 'время событий', text: 'c-accent', background: 'c-page', large: true },
  { name: 'подзаголовки', text: 'c-subtitle', background: 'c-page', large: true },
  { name: 'курсив на фоне страницы', text: 'c-italic', background: 'c-page', large: true },
  { name: 'курсив на карте', text: 'c-italic', background: 'c-map', large: true },
  { name: 'имена и дата на первом экране', text: 'c-heading', background: 'c-hero', large: true },
  { name: 'текст первого экрана', text: 'c-text', background: 'c-hero' },
  { name: 'курсив финала', text: 'c-italic', background: 'c-finale', large: true },
  { name: 'подпись финала', text: 'c-heading', background: 'c-finale', large: true },
  { name: 'подвал (9 px)', text: 'c-text-soft', background: 'c-finale' },
  { name: 'текст кнопки маршрута', text: 'c-route-text', background: 'c-map' },
  { name: 'кольцо фокуса', text: 'c-focus', background: 'c-page', large: true },
  // 07 · RSVP (план rsvp-site)
  { name: 'заголовок RSVP', text: 'c-heading', background: 'c-rsvp', large: true },
  { name: 'текст и подписи полей RSVP', text: 'c-text', background: 'c-rsvp' },
  { name: 'подсказки и сноска RSVP', text: 'c-text-soft', background: 'c-rsvp' },
  { name: 'невыбранный ответ и подсказка в поле', text: 'c-text-soft', background: 'c-field' },
  { name: 'введённый текст в поле', text: 'c-heading', background: 'c-field' },
  { name: 'выбранный ответ и кнопка', text: 'c-on-accent', background: 'c-accent' },
  { name: 'ошибки на фоне RSVP', text: 'c-error', background: 'c-rsvp' },
  { name: 'ошибки в поле и сводке', text: 'c-error', background: 'c-field' },
  { name: 'кольцо фокуса в RSVP', text: 'c-focus', background: 'c-rsvp', large: true },
];

// Принятое исключение: значения макета сохранены по решению владелицы (она продумала их
// намеренно); пересматривается после просмотра на настоящих устройствах (этап 8 плана,
// решение дизайн-слоя site-dolce-vita-small-text). Новые исключения сюда не добавляются без
// такого же решения.
const ACCEPTED_LOW_CONTRAST: Record<string, string> = {
  'текст кнопки маршрута': 'цвет кнопки как в макете (3,5 : 1), решение владелицы',
};

describe('контраст значений макета', () => {
  it.each(PAIRS.filter((pair) => !(pair.name in ACCEPTED_LOW_CONTRAST)))(
    '$name: не ниже порога',
    ({ text, background, large }) => {
      expect(contrast(token(text), token(background))).toBeGreaterThanOrEqual(large ? 3 : 4.5);
    },
  );

  it('принятое исключение явное: оно действительно ниже порога и записано с причиной', () => {
    for (const [name, reason] of Object.entries(ACCEPTED_LOW_CONTRAST)) {
      const pair = PAIRS.find((candidate) => candidate.name === name);
      expect(pair, name).toBeDefined();
      expect(reason.length).toBeGreaterThan(10);
      // если цвет поправят и исключение станет не нужно, оно должно уйти из списка
      expect(contrast(token(pair!.text), token(pair!.background))).toBeLessThan(
        pair!.large ? 3 : 4.5,
      );
    }
  });

  it('все цвета tokens.css — шестизначные hex', () => {
    const colors = css.match(/--c-[\w-]+:\s*[^;]+;/g) ?? [];
    expect(colors.length).toBeGreaterThanOrEqual(14);
    for (const line of colors) expect(line).toMatch(/:\s*#[0-9a-fA-F]{6};/);
  });
});
