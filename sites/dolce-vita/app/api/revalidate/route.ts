import { revalidateTag } from 'next/cache';
import { contentTag } from '@/lib/content-source';
import { handleRevalidate } from '@/lib/revalidate';
import { forgetWedding } from '@/lib/wedding-host';

// Сброс кэша свадьбы после публикации и смены адресов. `expire: 0` — следующее открытие страницы
// берёт свежий ответ API, а не прошлую версию (ADR сессии 2026-12-10); адреса свадьбы
// спрашиваются у API заново (план site-domains).
export const POST = (request: Request) =>
  handleRevalidate(request, (weddingId) => {
    revalidateTag(contentTag(weddingId), { expire: 0 });
    forgetWedding(weddingId);
  });
