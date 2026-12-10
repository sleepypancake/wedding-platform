// Рисованная линия расписания (ADR-03 тестового сайта, этап 3 плана site-content).
// Исходный рисунок из макета (Figma, «Vector 4») — девять изгибов на восемь событий в рамке
// 421,196 × 2223,03. Линия на любое число событий собирается из этих же изгибов: по одному на
// событие и последний — к правому краю. На восьми событиях получается исходный рисунок.

type Point = readonly [number, number];

interface Bend {
  from: Point;
  c1: Point;
  c2: Point;
  to: Point;
}

const START: Point = [89.2776, 0.0651652];

// Изгибы исходного рисунка по порядку (абсолютные координаты макета)
const BENDS: readonly Bend[] = [
  { from: START, c1: [114.292, 190.36], c2: [474.133, 173.921], to: [270.093, 293.478] },
  {
    from: [270.093, 293.478],
    c1: [66.0519, 413.036],
    c2: [413.313, 464.844],
    to: [284.807, 560.988],
  },
  {
    from: [284.807, 560.988],
    c1: [198.24, 625.754],
    c2: [-24.3677, 704.451],
    to: [2.77957, 894.752],
  },
  {
    from: [2.77957, 894.752],
    c1: [29.9269, 1085.05],
    c2: [198.482, 896.246],
    to: [297.56, 1087.04],
  },
  { from: [297.56, 1087.04], c1: [394.185, 1292.28], c2: [1.84964, 1051.68], to: [172.5, 1346.57] },
  { from: [172.5, 1346.57], c1: [235, 1454.57], c2: [479, 1456.07], to: [188, 1514.57] },
  { from: [188, 1514.57], c1: [188, 1514.57], c2: [-36.4998, 1553.07], to: [16.5003, 1724.57] },
  { from: [16.5003, 1724.57], c1: [47.9949, 1826.48], c2: [171.528, 1874.27], to: [276, 1848.07] },
];

// Последний изгиб — к правому нижнему углу
const FINAL: Bend = {
  from: [276, 1848.07],
  c1: [516.337, 1787.79],
  c2: [250.313, 2149.83],
  to: [421, 2222.57],
};

export const LINE_WIDTH = 421.196;
// широкий экран: x умножены на 1,9 прямо в данных пути (не через transform), штрих тонкий
export const WIDE_SCALE = 1.9;

// Какие изгибы идут подряд для `rows` событий: первые восемь по порядку, дальше — со второго
// по восьмой по кругу (восьмой кончается почти там, где начинается второй)
export function bendOrder(rows: number): number[] {
  const count = Math.max(1, Math.floor(rows));
  return Array.from({ length: count }, (_, index) =>
    index < BENDS.length ? index : 1 + ((index - BENDS.length) % (BENDS.length - 1)),
  );
}

const fmt = (value: number) => String(Math.round(value * 100) / 100);

export interface LinePath {
  d: string;
  box: { width: number; height: number };
}

// Путь линии для `rows` событий; `scaleX` — растяжение по ширине (широкий экран)
export function buildLinePath(rows: number, scaleX = 1): LinePath {
  const bends = [...bendOrder(rows).map((index) => BENDS[index]!), FINAL];
  const parts = [`M${fmt(START[0] * scaleX)} ${fmt(START[1])}`];
  let x = START[0];
  let y = START[1];

  for (const bend of bends) {
    // изгиб ставится от конца предыдущего: по y — сдвиг, по x — сдвиг первой опорной точки
    const dy = y - bend.from[1];
    const dx = x - bend.from[0];
    const point = ([px, py]: Point, shiftX: number) =>
      `${fmt((px + shiftX) * scaleX)} ${fmt(py + dy)}`;
    parts.push(`C${point(bend.c1, dx)} ${point(bend.c2, 0)} ${point(bend.to, 0)}`);
    x = bend.to[0];
    y = bend.to[1] + dy;
  }

  return {
    d: parts.join(''),
    box: {
      width: Math.round(LINE_WIDTH * scaleX * 1000) / 1000,
      height: Math.round((y + 0.46) * 100) / 100,
    },
  };
}
