'use client';

import { useEffect, useRef } from 'react';
import { drawProgress } from '@/lib/draw-progress';

// Лодочка плывёт по линии расписания вслед за прокруткой, за кормой — пузырьки, позади лодки
// остаётся бледный след линии. Идея и рисунок лодки — из черновика владелицы (BoatPath), здесь
// он приспособлен к сайту (ADR-03, дополнение 2026-12-10):
//  — линия растянута по блоку (`preserveAspectRatio="none"`), поэтому лодка и пузырьки лежат в
//    отдельном слое без искажений, а точка на линии пересчитывается в пиксели;
//  — прогресс считает `drawProgress`, как у прежней линии;
//  — без JavaScript и при «уменьшить движение» компонент не нужен: линия видна целиком (CSS);
//  — цикл кадров останавливается, когда блок ушёл с экрана и лодка уже на месте.

interface Props {
  // путь линии и размер его системы координат (из line-paths.ts)
  d: string;
  box: { readonly width: number; readonly height: number };
  // класс обоих слоёв: он же задаёт положение и показ на узком или широком экране
  className: string;
  // размер лодки: 1 — около 30 px в длину
  boatScale?: number;
}

interface Bubble {
  el: SVGCircleElement;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  age: number;
  life: number;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function BoatPath({ d, box, className, boatScale = 1.4 }: Props) {
  const lineRef = useRef<SVGSVGElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const boatRef = useRef<SVGGElement>(null);
  const bubblesRef = useRef<SVGGElement>(null);

  useEffect(() => {
    const line = lineRef.current;
    const path = pathRef.current;
    const boat = boatRef.current;
    const layer = bubblesRef.current;
    if (!line || !path || !boat || !layer) return;

    const length = path.getTotalLength();
    const bubbles: Bubble[] = [];
    let target = 0;
    let current = 0;
    let scaleX = 1;
    let scaleY = 1;
    let visible = true;
    let raf = 0;
    let last = performance.now();
    let spawnAcc = 0;

    // размеры и прогресс: прежняя точка на 65 % высоты окна (drawProgress)
    const measure = () => {
      const rect = line.getBoundingClientRect();
      if (!rect.height || !rect.width) return false; // слой скрыт стилями (другая ширина экрана)
      scaleX = rect.width / box.width;
      scaleY = rect.height / box.height;
      // прогресс — по всему блоку расписания (родитель слоя), как у прежней линии
      const block = (line.parentElement ?? line).getBoundingClientRect();
      target = drawProgress(block.top, block.height, window.innerHeight);
      return true;
    };

    const spawn = (x: number, y: number, tx: number, ty: number, dir: number) => {
      const el = document.createElementNS(SVG_NS, 'circle');
      el.setAttribute(
        'class',
        Math.random() < 0.35 ? 'boat-bubble boat-bubble-fill' : 'boat-bubble',
      );
      layer.appendChild(el);
      // перпендикуляр к движению: пузырьки расходятся «усами»
      const nx = -ty;
      const ny = tx;
      const side = (Math.random() - 0.5) * 2;
      bubbles.push({
        el,
        x: x + nx * side * 3,
        y: y + ny * side * 3,
        vx: (-tx * dir * 0.012 + nx * side * 0.01) * boatScale,
        vy: (-ty * dir * 0.012 + ny * side * 0.01) * boatScale,
        r: (0.8 + Math.random() * 1.4) * boatScale,
        age: 0,
        life: 600 + Math.random() * 600,
      });
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(50, now - last);
      last = now;
      if (!measure()) return;

      const previous = current;
      current += (target - current) * 0.12; // плавно догоняем прокрутку
      if (Math.abs(target - current) < 0.0005) current = target;
      const at = current * length;

      // точка и направление в пикселях слоя
      const point = path.getPointAtLength(at);
      const behind = path.getPointAtLength(Math.max(0, at - 1.5));
      const ahead = path.getPointAtLength(Math.min(length, at + 1.5));
      let tx = (ahead.x - behind.x) * scaleX;
      let ty = (ahead.y - behind.y) * scaleY;
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl;
      ty /= tl;
      const px = point.x * scaleX;
      const py = point.y * scaleY;

      const angle = (Math.atan2(ty, tx) * 180) / Math.PI;
      const flip = Math.abs(angle) > 90; // плывём влево: зеркалим, чтобы лодка не была вверх дном
      const bob = Math.sin(now / 380) * 0.8; // лёгкое покачивание на волнах
      const tilt = Math.sin(now / 520) * 3;
      boat.setAttribute(
        'transform',
        `translate(${px} ${py}) rotate(${angle}) scale(${boatScale} ${flip ? -boatScale : boatScale}) translate(0 ${bob}) rotate(${tilt})`,
      );
      boat.style.visibility = 'visible';

      // след: линия нарисована до лодки (pathLength=1, значение от 0 до 1)
      path.style.strokeDashoffset = String(1 - current);

      // пузырьки за кормой, только пока лодка движется
      const speed = Math.abs(current - previous) * length;
      const dir = current >= previous ? 1 : -1;
      if (speed > 0.05) {
        spawnAcc += dt * clamp(speed, 0, 4);
        while (spawnAcc > 35) {
          spawnAcc -= 35;
          spawn(px - tx * dir * 14 * boatScale, py - ty * dir * 14 * boatScale, tx, ty, dir);
        }
      }

      for (let i = bubbles.length - 1; i >= 0; i--) {
        const bubble = bubbles[i]!;
        bubble.age += dt;
        const k = bubble.age / bubble.life;
        if (k >= 1) {
          bubble.el.remove();
          bubbles.splice(i, 1);
          continue;
        }
        bubble.x += bubble.vx * dt;
        bubble.y += bubble.vy * dt;
        bubble.el.setAttribute('cx', String(bubble.x));
        bubble.el.setAttribute('cy', String(bubble.y));
        bubble.el.setAttribute('r', String(bubble.r * (0.6 + k * 0.9)));
        bubble.el.setAttribute('opacity', String(0.7 * (1 - k)));
      }

      // линия вне экрана: когда лодка доплыла и пузырьки растаяли, кадры больше не нужны
      if (!visible && current === target && bubbles.length === 0) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };

    const start = () => {
      if (raf || !visible) return;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };

    // первый кадр без «доезда» с нуля: страница, открытая посреди прокрутки, сразу на месте
    if (measure()) current = target;

    // цикл кадров — только пока линия на экране
    const observer =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(([entry]) => {
            visible = entry?.isIntersecting ?? true;
            if (visible) start(); // уходя с экрана, цикл сам доводит лодку до места и останавливается
          })
        : null;
    observer?.observe(line.parentElement ?? line);
    start();

    return () => {
      observer?.disconnect();
      stop();
      bubbles.forEach((bubble) => bubble.el.remove());
    };
  }, [d, box.width, box.height, boatScale]);

  return (
    <>
      <svg
        ref={lineRef}
        className={className}
        viewBox={`0 0 ${box.width} ${box.height}`}
        preserveAspectRatio="none"
        focusable="false"
      >
        <path ref={pathRef} className="boat-trail" d={d} pathLength={1} />
      </svg>
      {/* слой лодки без viewBox: единицы — пиксели, лодку не сплющивает */}
      <svg className={`${className} boat-layer`} focusable="false">
        <g ref={bubblesRef} />
        {/* нарисована носом вправо, ватерлиния на y = 0 */}
        <g ref={boatRef} className="boat">
          <path className="boat-hull" d="M-15 -4 Q-12 5 0 5 Q11 5 15 -5 Z" />
          <line className="boat-mast" x1="0" y1="-4" x2="0" y2="-22" />
          <path className="boat-sail" d="M1.5 -21 L1.5 -6 L12 -6 Z" />
          <path className="boat-sail" d="M-1.5 -18 L-1.5 -6 L-9 -6 Z" />
          <path className="boat-flag" d="M0 -22 L5 -20.5 L0 -19 Z" />
        </g>
      </svg>
    </>
  );
}
