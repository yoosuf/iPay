import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BinLookupService } from './bin-lookup.service';
import { CircuitBreakerService } from './circuit-breaker.service';
import { SmartRoutingService } from './smart-routing.service';
import { CascadingOrchestratorService } from './cascading-orchestrator.service';
import { GatewaysModule } from '../gateways/gateways.module';
import { PaymentTransactionEntity } from '../../database/entities/payment-transaction.entity';
import { CascadeAttemptEntity } from '../../database/entities/cascade-attempt.entity';

@Module({
  imports: [
    GatewaysModule,
    TypeOrmModule.forFeature([PaymentTransactionEntity, CascadeAttemptEntity]),
  ],
  providers: [
    BinLookupService,
    CircuitBreakerService,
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
