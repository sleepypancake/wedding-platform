// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Контраст пар значений светлой темы считается из самого index.css (ADR-01 плана admin-design):
// поменяли цвет — тест сразу скажет, если текст или рамка стали плохо видны.

const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8');
const root = css.slice(css.indexOf(':root {'), css.indexOf('}', css.indexOf(':root {')));
const tokens = Object.fromEntries(
  [...root.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map(([, name, value]) => [name, value!]),
);

type Rgb = [number, number, number];

function token(name: string): Rgb {
  const hex = tokens[name];
  if (!hex) throw new Error(`В :root нет значения --${name} в виде #rrggbb`);
  return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16)) as Rgb;
}

// цвет с прозрачностью поверх подложки — так его и видит глаз
const over = (color: Rgb, alpha: number, base: Rgb): Rgb =>
  color.map((channel, index) => channel * alpha + base[index]! * (1 - alpha)) as Rgb;

function luminance(color: Rgb): number {
  const [r, g, b] = color.map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}

const TEXT = 4.5;
const NON_TEXT = 3;

describe('контраст цветов админки', () => {
  const background = token('background');
  const card = token('card');

  it.each([
    ['основной текст на фоне', 'foreground', 'background'],
    ['основной текст на карточке', 'foreground', 'card'],
    ['подписи на фоне', 'muted-foreground', 'background'],
    ['подписи на карточке', 'muted-foreground', 'card'],
    ['подписи на мягкой подложке', 'muted-foreground', 'muted'],
    ['текст основной кнопки', 'primary-foreground', 'primary'],
    ['акцент (ссылки, текущий раздел) на фоне', 'primary', 'background'],
    ['акцент на карточке', 'primary', 'card'],
    ['текущий раздел на подложке', 'primary', 'secondary'],
    ['текст на мягкой подложке', 'secondary-foreground', 'secondary'],
    ['ошибка на фоне', 'destructive', 'background'],
    ['ошибка на карточке', 'destructive', 'card'],
  ])('текст: %s — не ниже 4.5:1', (_, text, base) => {
    expect(contrast(token(text), token(base))).toBeGreaterThanOrEqual(TEXT);
  });

  it.each([
    ['рамка поля на фоне', 'input', 'background'],
    ['рамка поля на карточке', 'input', 'card'],
    ['кольцо фокуса на фоне', 'ring', 'background'],
    ['кольцо фокуса на карточке', 'ring', 'card'],
  ])('рамки: %s — не ниже 3:1', (_, line, base) => {
    expect(contrast(token(line), token(base))).toBeGreaterThanOrEqual(NON_TEXT);
  });

  it('текст значков статусов читается на их подложке', () => {
    const primary = token('primary');
    const destructive = token('destructive');
    // success: bg-primary/12, danger: bg-destructive/10 — поверх карточки и фона
    for (const base of [card, background]) {
      expect(contrast(primary, over(primary, 0.12, base))).toBeGreaterThanOrEqual(TEXT);
      expect(contrast(destructive, over(destructive, 0.1, base))).toBeGreaterThanOrEqual(TEXT);
    }
  });
});
