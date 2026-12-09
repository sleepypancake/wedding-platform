import type { ReactNode } from 'react';
import '@/app/globals.css';

// Корневая разметка: у каждой группы маршрутов свой <html>, чтобы у страницы был свой lang
export function Document({ lang, children }: { lang: string; children: ReactNode }) {
  return (
    <html lang={lang}>
      <body>{children}</body>
    </html>
  );
}
