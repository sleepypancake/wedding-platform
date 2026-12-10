import localFont from 'next/font/local';

// Шрифты лежат в репозитории (app/fonts, NOTICE.md), к серверам Google страница не обращается
// (ADR-04, ADR-07). Армянские шрифты не предзагружаются: браузер берёт их, только если в тексте
// есть армянские буквы, потому что в стеке они идут после латинских.
// Армянские шрифты берутся только для армянских букв: иначе браузер скачал бы их ради любого
// символа, которого нет в латинском шрифте (например, стрелки «↗»). Значения загрузчика шрифтов
// должны быть литералами, поэтому диапазон записан в обоих шрифтах (U+0530–058F и U+FB13–FB17).
export const cormorant = localFont({
  src: [
    {
      path: './fonts/cormorant-garamond/cormorant-garamond-regular.woff2',
      weight: '400',
      style: 'normal',
    },
    {
      path: './fonts/cormorant-garamond/cormorant-garamond-italic.woff2',
      weight: '400',
      style: 'italic',
    },
  ],
  variable: '--font-cormorant',
  display: 'swap',
  fallback: ['Georgia', 'Times New Roman', 'serif'],
});

export const manrope = localFont({
  src: './fonts/manrope/manrope-regular.woff2',
  weight: '400',
  style: 'normal',
  variable: '--font-manrope',
  display: 'swap',
  fallback: ['system-ui', 'sans-serif'],
});

// Arian AMU Serif, обрезанный и переименованный по условиям его лицензии
export const armenianSerif = localFont({
  src: [
    {
      path: './fonts/dolce-armenian-serif/dolce-armenian-serif-regular.woff2',
      weight: '400',
      style: 'normal',
    },
    {
      path: './fonts/dolce-armenian-serif/dolce-armenian-serif-italic.woff2',
      weight: '400',
      style: 'italic',
    },
  ],
  variable: '--font-armenian-serif',
  declarations: [{ prop: 'unicode-range', value: 'U+0530-058F, U+FB13-FB17' }],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const armenianSans = localFont({
  src: './fonts/noto-sans-armenian/noto-sans-armenian-regular.woff2',
  weight: '400',
  style: 'normal',
  variable: '--font-armenian-sans',
  declarations: [{ prop: 'unicode-range', value: 'U+0530-058F, U+FB13-FB17' }],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const fontVariables = [
  cormorant.variable,
  manrope.variable,
  armenianSerif.variable,
  armenianSans.variable,
].join(' ');
