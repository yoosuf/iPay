import { Injectable, Logger, Optional } from '@nestjs/common';
import { BinLookupService } from './bin-lookup.service';
import { CircuitBreakerService } from './circuit-breaker.service';
import {
  GatewaySaleRequest,
  GatewayCode,
} from '../gateways/interfaces/payment-gateway-adapter.interface';
import { IRoutingRuleStrategy } from './strategies/routing-rule.strategy';
import {
  ExplicitProviderStrategy,
  DigitalWalletStrategy,
  CryptoDirectStrategy,
  PixInstantStrategy,
  CreatorPlatformStrategy,
  RegionalDomesticStrategy,
  GlobalDefaultStrategy,
} from './strategies/routing-strategies';

export interface RoutingPlan {
  primaryGatewayCode: GatewayCode;
  fallbackChain: GatewayCode[];
  reason: string;
  ruleMatched: string;
  require3DS: boolean;
}

/**
 * SmartRoutingService (SOLID: Open/Closed Principle & Single Responsibility).
 * Coordinates pluggable routing strategies dynamically to maximize payment authorization
 * while keeping individual rule logic completely decoupled and testable.
 */
@Injectable()
export class SmartRoutingService {
  private readonly logger = new Logger(SmartRoutingService.name);
  private readonly strategies: IRoutingRuleStrategy[];

  constructor(
    binLookup: BinLookupService,
    circuitBreaker: CircuitBreakerService,
    @Optional() injectedStrategies?: IRoutingRuleStrategy[],
  ) {
    if (injectedStrategies && injectedStrategies.length > 0) {
      this.strategies = [...injectedStrategies].sort((a, b) => a.priority - b.priority);
    } else {
      // Default production strategy pipeline sorted by priority
      this.strategies = [
        new ExplicitProviderStrategy(),
        new DigitalWalletStrategy(circuitBreaker),
        new CryptoDirectStrategy(),
        new PixInstantStrategy(),
        new CreatorPlatformStrategy(circuitBreaker),
        new RegionalDomesticStrategy(binLookup, circuitBreaker),
        new GlobalDefaultStrategy(circuitBreaker),
      ].sort((a, b) => a.priority - b.priority);
    }
  }

  resolveRoutingPlan(request: GatewaySaleRequest): RoutingPlan {
    for (const strategy of this.strategies) {
      if (strategy.canHandle(request)) {
        const plan = strategy.resolve(request);
        this.logger.log(
          `[SmartRouting] Matched ${plan.ruleMatched}: Primary=${plan.primaryGatewayCode}, Fallbacks=[${plan.fallbackChain.join(', ')}]`,
        );
        return plan;
      }
    }

    // Safety fallback
    return {
      primaryGatewayCode: 'STRIPE',
      fallbackChain: ['CHECKOUT', 'NUVEI'],
      reason: 'Ultimate fallback acquirer',
      ruleMatched: 'RULE_ULTIMATE_FALLBACK',
      require3DS: false,
    };
  }
}
