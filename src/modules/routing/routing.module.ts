import { Module } from '@nestjs/common';
import { BinLookupService } from './bin-lookup.service';
import { CircuitBreakerService } from './circuit-breaker.service';
import { SmartRoutingService } from './smart-routing.service';
import { CascadingOrchestratorService } from './cascading-orchestrator.service';
import { GatewaysModule } from '../gateways/gateways.module';

@Module({
  imports: [GatewaysModule],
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
