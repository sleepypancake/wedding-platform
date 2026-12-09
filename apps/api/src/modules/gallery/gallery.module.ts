import { Module } from '@nestjs/common';
import { AlbumsService } from './albums.service.js';
import { GalleryController } from './gallery.controller.js';
import { GalleryModules } from './gallery-modules.js';
import { PhotoIngest } from './photo-ingest.js';
import { PhotosService } from './photos.service.js';

@Module({
  controllers: [GalleryController],
  providers: [AlbumsService, PhotosService, GalleryModules, PhotoIngest],
  exports: [GalleryModules, PhotoIngest],
})
export class GalleryModule {}
