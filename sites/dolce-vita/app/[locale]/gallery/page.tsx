import { GalleryApp } from '@/components/gallery/gallery-app';
import { requireFeature } from '@/lib/features';

export default async function LocaleGalleryPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  requireFeature('gallery');
  const { locale } = await params;
  return <GalleryApp routeLocale={locale} />;
}
