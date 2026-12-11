import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { SiteContentModule } from '../site-content/site-content.module.js';
import { siteThrottle } from '../site-content/site-throttle.js';
import { DomainVerifier } from './domain-verifier.js';
import { DomainsController } from './domains.controller.js';
import { DomainsService } from './domains.service.js';
import { SiteRoutingController } from './site-routing.controller.js';

// Адреса сайтов и выбор свадьбы по адресу (план site-domains)
@Module({
  imports: [SiteContentModule, ThrottlerModule.forRoot(siteThrottle)],
  controllers: [DomainsController, SiteRoutingController],
  providers: [DomainsService, DomainVerifier],
})
export class SiteDomainsModule {}
