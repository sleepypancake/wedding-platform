import { proxyContentMedia } from '@/lib/content-media';

// Фото наполнения сайта (ADR-07 site-content): не зависит от флага галереи
export const GET = async (
  request: Request,
  { params }: { params: Promise<{ assetId: string; variant: string }> },
) => {
  const { assetId, variant } = await params;
  return proxyContentMedia(request, assetId, variant);
};
