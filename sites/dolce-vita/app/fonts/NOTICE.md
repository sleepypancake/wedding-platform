# Шрифты сайта

Все файлы — обрезанные копии (только нужные наборы символов), формат `woff2`. Отдельно от сайта
эти файлы не распространяются и не продаются.

| Файл                     | Семейство в CSS                        | Откуда                                                             | Лицензия                                                                         |
| ------------------------ | -------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| `cormorant-garamond/*`   | Cormorant Garamond (Regular, Italic)   | репозиторий `google/fonts`, `ofl/cormorantgaramond`                | SIL OFL 1.1 — `cormorant-garamond/OFL.txt`                                       |
| `manrope/*`              | Manrope (Regular)                      | `google/fonts`, `ofl/manrope`                                      | SIL OFL 1.1 — `manrope/OFL.txt`                                                  |
| `noto-sans-armenian/*`   | Noto Sans Armenian (Regular)           | `google/fonts`, `ofl/notosansarmenian`                             | SIL OFL 1.1 — `noto-sans-armenian/OFL.txt`                                       |
| `dolce-armenian-serif/*` | Dolce Armenian Serif (Regular, Italic) | **Основан на Arian AMU Serif**, Рубен Акопян (Tarumian), 1998–2011 | собственная лицензия автора — `dolce-armenian-serif/LICENSE.txt` (без изменений) |

## Arian AMU Serif → Dolce Armenian Serif

Файлы `dolce-armenian-serif/*` — **изменённый** шрифт Arian AMU Serif (Regular и Italic):
оставлены только армянские символы (`U+0530–058F`, `U+FB13–FB17`), семейство переименовано,
как требует лицензия (в названии нет слов «Arian», «AMU», «Tarumian»). Текст лицензии лежит
рядом без изменений. Шрифт нигде не продаётся и не выкладывается отдельно от сайта. Лицензия
прямо не говорит про встраивание в сайт и про обрезку — это вопрос к автору (адрес — в
`LICENSE.txt`); если автор возразит, шрифт заменяется на Noto Serif Armenian (ADR-07).

## Как получены файлы

`subset-fonts.py` (fonttools + brotli во временном окружении вне репозитория): переменные шрифты
Google Fonts фиксируются на начертании Regular (`wght=400`), затем обрезаются до латиницы и
кириллицы (Cormorant, Manrope) или армянских символов (Noto Sans Armenian, Dolce Armenian Serif).
Пути к исходным файлам задаются переменными окружения, в репозитории исходников нет.
