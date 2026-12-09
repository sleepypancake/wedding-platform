import { isId, proxyGalleryRequest } from '@/lib/gallery-proxy';

export const GET = async (
  request: Request,
  { params }: { params: Promise<{ albumId: string }> },
) => {
  const { albumId: rawId } = await params;
  // регистр идентификатора не должен давать обход лимита попыток в API
  const albumId = rawId.toLowerCase();
  if (!isId(albumId)) return new Response(null, { status: 404 });
  return proxyGalleryRequest(request, {
    path: `/gallery/albums/${albumId}/photos`,
    method: 'GET',
    token: 'optional',
    albumAccess: true,
  });
};
