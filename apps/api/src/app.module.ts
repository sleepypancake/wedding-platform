import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { DatabaseModule } from './infrastructure/database/database.module.js';
import { ImagesModule } from './infrastructure/images/images.module.js';
import { StorageModule } from './infrastructure/storage/storage.module.js';
import { AccessModule } from './modules/access/access.module.js';
import { WeddingAccessGuard } from './modules/access/wedding-access.guard.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { SameOriginGuard } from './modules/auth/same-origin.guard.js';
import { SessionGuard } from './modules/auth/session.guard.js';
import { GalleryModule } from './modules/gallery/gallery.module.js';
import { GalleryPublicModule } from './modules/gallery-public/gallery-public.module.js';
import { GuestUploadsModule } from './modules/guest-uploads/guest-uploads.module.js';
import { GuestsModule } from './modules/guests/guests.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { InvitationsModule } from './modules/invitations/invitations.module.js';
import { MembersModule } from './modules/members/members.module.js';
import { QuestionsModule } from './modules/questions/questions.module.js';
import { ResponsesModule } from './modules/responses/responses.module.js';
import { RsvpModule } from './modules/rsvp/rsvp.module.js';
import { SiteContentModule } from './modules/site-content/site-content.module.js';
import { SiteDomainsModule } from './modules/site-domains/site-domains.module.js';
import { WeddingsModule } from './modules/weddings/weddings.module.js';
import { ConfigModule } from './shared/config.module.js';
import { InvalidJsonFilter } from './shared/invalid-json.filter.js';

@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    StorageModule,
    ImagesModule,
    AccessModule,
    AuthModule,
    HealthModule,
    WeddingsModule,
    MembersModule,
    GuestsModule,
    GalleryModule,
    GalleryPublicModule,
    GuestUploadsModule,
    InvitationsModule,
    RsvpModule,
    QuestionsModule,
    ResponsesModule,
    SiteContentModule,
    SiteDomainsModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: InvalidJsonFilter },
    // проверяет параметры, у которых указана Zod-схема: @Body({ schema })
    { provide: APP_PIPE, useValue: new StandardSchemaValidationPipe() },
    // порядок важен: источник запроса, затем сессия, затем доступ к свадьбе
    { provide: APP_GUARD, useClass: SameOriginGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
    { provide: APP_GUARD, useClass: WeddingAccessGuard },
  ],
})
export class AppModule {}
