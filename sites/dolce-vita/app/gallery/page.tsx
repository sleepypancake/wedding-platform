import { GalleryApp } from '@/components/gallery/gallery-app';
import { requireFeature } from '@/lib/features';

export default function GalleryPage() {
  requireFeature('gallery');
  return <GalleryApp routeLocale={null} />;
}
