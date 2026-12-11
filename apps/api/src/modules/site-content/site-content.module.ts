import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { GalleryModule } from '../gallery/gallery.module.js';
import { PreviewKeys } from './preview-key.js';
import { SiteNotifier } from './site-notifier.js';
import { SitePublicController } from './site-public.controller.js';
import { siteThrottle } from './site-throttle.js';
import { SiteViewService } from './site-view.service.js';
import { WebsiteController } from './website.controller.js';
import { WebsiteService } from './website.service.js';

// Наполнение сайта свадьбы (план site-content): черновик и публикация в админке, чтение
// сервером сайта
@Module({
  imports: [GalleryModule, ThrottlerModule.forRoot(siteThrottle)],
  controllers: [WebsiteController, SitePublicController],
  providers: [WebsiteService, SiteViewService, PreviewKeys, SiteNotifier],
  // адреса сайта (site-domains) тоже просят сайт обновиться
  exports: [SiteNotifier],
})
export class SiteContentModule {}
