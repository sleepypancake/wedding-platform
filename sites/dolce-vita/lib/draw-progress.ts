// Точка на высоте окна, за которой идёт «кончик» линии расписания (ADR-03)
export const DRAW_POINT = 0.65;

// Сколько линии нарисовано, от 0 до 1. `top` — расстояние от верха окна до верха блока,
// `height` — высота блока, `viewportHeight` — высота окна. Пустой блок или окно без высоты дают
// 1: линия видна целиком, ничего не прячется.
export function drawProgress(top: number, height: number, viewportHeight: number): number {
  if (!Number.isFinite(top) || !(height > 0) || !(viewportHeight > 0)) return 1;
  const progress = (viewportHeight * DRAW_POINT - top) / height;
  return Math.min(1, Math.max(0, progress));
}
