import { Module } from '@nestjs/common';
import { GuestImportController } from './guest-import.controller.js';
import { GuestImportService } from './guest-import.service.js';
import { GuestsController } from './guests.controller.js';
import { GuestsService } from './guests.service.js';

@Module({
  controllers: [GuestsController, GuestImportController],
  providers: [GuestsService, GuestImportService],
})
export class GuestsModule {}
