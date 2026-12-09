import { withFeature } from '@/lib/features';
import { proxyGalleryRequest } from '@/lib/gallery-proxy';

export const GET = withFeature('gallery', (request: Request) =>
  proxyGalleryRequest(request, { path: '/guest/uploads', method: 'GET', token: 'required' }),
);

export const POST = withFeature('gallery', (request: Request) =>
  proxyGalleryRequest(request, {
    path: '/guest/uploads',
    method: 'POST',
    token: 'required',
    body: 'file',
  }),
);
