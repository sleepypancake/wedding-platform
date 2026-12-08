import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { AccessModule } from '../access/access.module.js';
import { AccountLinkService } from './account-link.service.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { loginThrottle } from './login-throttle.js';
import { SessionService } from './session.service.js';

@Module({
  imports: [ThrottlerModule.forRoot(loginThrottle), AccessModule],
  controllers: [AuthController],
  providers: [AccountLinkService, AuthService, SessionService],
  exports: [AccountLinkService, SessionService],
})
export class AuthModule {}
