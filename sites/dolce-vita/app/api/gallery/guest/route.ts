import { withFeature } from '@/lib/features';
import { proxyGalleryRequest } from '@/lib/gallery-proxy';

export const GET = withFeature('gallery', (request: Request) =>
  proxyGalleryRequest(request, { path: '/guest/gallery', method: 'GET', token: 'required' }),
);
