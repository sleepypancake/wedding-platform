/* eslint-disable @next/next/no-img-element -- готовые статичные файлы в public/art: оптимизатор Next.js им не нужен (ADR-05) */

import type { CSSProperties } from 'react';
import { ART, type ArtName } from './art';

// Картинка-украшение: пустой alt, размеры из макета, ленивая загрузка
export function Illustration({
  name,
  className,
  eager = false,
  style,
}: {
  name: ArtName;
  className?: string;
  eager?: boolean;
  style?: CSSProperties;
}) {
  const { src, width, height } = ART[name];
  return (
    <img
      src={src}
      width={width}
      height={height}
      alt=""
      className={className}
      style={style}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
    />
  );
}
