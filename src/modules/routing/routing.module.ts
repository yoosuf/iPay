import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BinLookupService } from './bin-lookup.service';
import { CircuitBreakerService } from './circuit-breaker.service';
import { SmartRoutingService } from './smart-routing.service';
import { CascadingOrchestratorService } from './cascading-orchestrator.service';
import { GatewaysModule } from '../gateways/gateways.module';
import { PaymentTransactionEntity } from '../../database/entities/payment-transaction.entity';
import { CascadeAttemptEntity } from '../../database/entities/cascade-attempt.entity';

import {
  ExplicitProviderStrategy,
  DigitalWalletStrategy,
  CryptoDirectStrategy,
  PixInstantStrategy,
  CreatorPlatformStrategy,
  RegionalDomesticStrategy,
  GlobalDefaultStrategy,
} from './strategies/routing-strategies';

@Module({
  imports: [
    GatewaysModule,
    TypeOrmModule.forFeature([PaymentTransactionEntity, CascadeAttemptEntity]),
  ],
  providers: [
    BinLookupService,
    CircuitBreakerService,
    ExplicitProviderStrategy,
    DigitalWalletStrategy,
    CryptoDirectStrategy,
    PixInstantStrategy,
    CreatorPlatformStrategy,
    RegionalDomesticStrategy,
    GlobalDefaultStrategy,
    SmartRoutingService,
    CascadingOrchestratorService,
  ],
  exports: [
    BinLookupService,
    CircuitBreakerService,
    SmartRoutingService,
    CascadingOrchestratorService,
  ],
})
export class RoutingModule {}
