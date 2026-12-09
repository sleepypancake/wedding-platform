import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { GalleryModule } from '../gallery/gallery.module.js';
import { GuestUploadsController } from './guest-uploads.controller.js';
import { GuestUploadsService } from './guest-uploads.service.js';
import { uploadThrottle } from './upload-throttle.js';

@Module({
  imports: [GalleryModule, ThrottlerModule.forRoot(uploadThrottle)],
  controllers: [GuestUploadsController],
  providers: [GuestUploadsService],
})
export class GuestUploadsModule {}
