import { withFeature } from '@/lib/features';
import { isId, proxyGalleryRequest } from '@/lib/gallery-proxy';

export const DELETE = withFeature(
  'gallery',
  async (request: Request, { params }: { params: Promise<{ photoId: string }> }) => {
    const { photoId: rawId } = await params;
    const photoId = rawId.toLowerCase();
    if (!isId(photoId)) return new Response(null, { status: 404 });
    return proxyGalleryRequest(request, {
      path: `/guest/uploads/${photoId}`,
      method: 'DELETE',
      token: 'required',
    });
  },
);
