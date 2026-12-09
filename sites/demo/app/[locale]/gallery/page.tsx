import { GalleryApp } from '@/components/gallery/gallery-app';

export default async function LocaleGalleryPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return <GalleryApp routeLocale={locale} />;
}
