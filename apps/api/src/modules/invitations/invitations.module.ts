import { Module } from '@nestjs/common';
import { InvitationsController } from './invitations.controller.js';
import { InvitationsService } from './invitations.service.js';
import { TokenCipher } from './token-cipher.js';

@Module({
  controllers: [InvitationsController],
  providers: [InvitationsService, TokenCipher],
})
export class InvitationsModule {}
