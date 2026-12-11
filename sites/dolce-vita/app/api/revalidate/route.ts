import { revalidateTag } from 'next/cache';
import { contentTag } from '@/lib/content-source';
import { handleRevalidate } from '@/lib/revalidate';

// Сброс кэша наполнения свадьбы после публикации. `expire: 0` — следующее открытие страницы берёт
// свежий ответ API, а не прошлую версию (ADR сессии 2026-12-10).
export const POST = (request: Request) =>
  handleRevalidate(request, (weddingId) => revalidateTag(contentTag(weddingId), { expire: 0 }));
