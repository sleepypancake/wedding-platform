import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { AccessModule } from '../access/access.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { loginThrottle } from './login-throttle.js';
import { SessionService } from './session.service.js';

@Module({
  imports: [ThrottlerModule.forRoot(loginThrottle), AccessModule],
  controllers: [AuthController],
  providers: [AuthService, SessionService],
  exports: [SessionService],
})
export class AuthModule {}
