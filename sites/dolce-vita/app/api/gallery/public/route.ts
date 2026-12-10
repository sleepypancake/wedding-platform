import { withFeature } from '@/lib/features';
import { proxyGalleryRequest } from '@/lib/gallery-proxy';

// Какая свадьба показывается на этом сайте — настройка сайта, а не запрос гостя
export const GET = withFeature('gallery', (request: Request) => {
  const weddingId = process.env.WEDDING_ID ?? '';
  return proxyGalleryRequest(request, {
    path: `/public/weddings/${encodeURIComponent(weddingId)}/gallery`,
    method: 'GET',
    token: 'none',
  });
});
