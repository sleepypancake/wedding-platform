import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { GuestController } from './guest.controller.js';
import { guestThrottle } from './guest-throttle.js';
import { RsvpAdminController } from './rsvp-admin.controller.js';
import { RsvpService } from './rsvp.service.js';
import { GuestTokens } from './guest-tokens.js';

@Module({
  imports: [ThrottlerModule.forRoot(guestThrottle)],
  controllers: [GuestController, RsvpAdminController],
  providers: [RsvpService, GuestTokens],
})
export class RsvpModule {}
