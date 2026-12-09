import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { GalleryModule } from '../gallery/gallery.module.js';
import { AlbumAccess } from './album-access.js';
import { GalleryPublicController } from './gallery-public.controller.js';
import { galleryThrottle } from './gallery-throttle.js';
import { GalleryViewService } from './gallery-view.service.js';

@Module({
  imports: [GalleryModule, ThrottlerModule.forRoot(galleryThrottle)],
  controllers: [GalleryPublicController],
  providers: [GalleryViewService, AlbumAccess],
  exports: [GalleryViewService],
})
export class GalleryPublicModule {}
