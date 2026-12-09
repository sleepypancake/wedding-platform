import { isId, proxyGalleryRequest } from '@/lib/gallery-proxy';

export const GET = async (
  request: Request,
  { params }: { params: Promise<{ albumId: string }> },
) => {
  const { albumId } = await params;
  if (!isId(albumId)) return new Response(null, { status: 404 });
  return proxyGalleryRequest(request, {
    path: `/gallery/albums/${albumId}/photos`,
    method: 'GET',
    token: 'optional',
    albumAccess: true,
  });
};
