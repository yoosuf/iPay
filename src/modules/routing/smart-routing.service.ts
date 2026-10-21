import { Injectable, Logger } from '@nestjs/common';
import { BinLookupService } from './bin-lookup.service';
import { CircuitBreakerService } from './circuit-breaker.service';
import {
  GatewaySaleRequest,
  GatewayCode,
} from '../gateways/interfaces/payment-gateway-adapter.interface';

export interface RoutingPlan {
  primaryGatewayCode: GatewayCode;
  fallbackChain: GatewayCode[];
  reason: string;
  ruleMatched: string;
  require3DS: boolean;
}

@Injectable()
export class SmartRoutingService {
  private readonly logger = new Logger(SmartRoutingService.name);

  constructor(
    private readonly binLookup: BinLookupService,
    private readonly circuitBreaker: CircuitBreakerService,
  ) {}

  resolveRoutingPlan(request: GatewaySaleRequest): RoutingPlan {
    // 0. Explicit Merchant or Customer Gateway Preference (e.g. custom/future provider)
    const preferredGateway = (request.metadata?.preferredGateway as string)?.toUpperCase();
    if (preferredGateway) {
      return {
        primaryGatewayCode: preferredGateway,
        fallbackChain: ['STRIPE', 'CHECKOUT', 'NUVEI'].filter(g => g !== preferredGateway),
        reason: `Explicit gateway preference specified: ${preferredGateway}`,
        ruleMatched: 'RULE_EXPLICIT_PROVIDER',
        require3DS: false,
      };
    }

    // 1. Channel-specific overrides (APM, Crypto, PayPal Wallet)
    if (request.channel === 'CRYPTO') {
      return {
        primaryGatewayCode: 'CRYPTO',
        fallbackChain: [],
        reason: 'Direct crypto stablecoin rail requested',
        ruleMatched: 'RULE_CRYPTO_DIRECT',
        require3DS: false,
      };
    }

    if (request.channel === 'APM_INSTANT') {
      if (request.currency === 'BRL' || request.billingCountry === 'BR') {
        return {
          primaryGatewayCode: 'PIX',
          fallbackChain: ['CHECKOUT', 'STRIPE'],
          reason: 'Brazil instant Pix rail selected',
          ruleMatched: 'RULE_BRAZIL_PIX',
          require3DS: false,
        };
      }
      // Digital Wallet APM (e.g. PayPal / Venmo)
      if (request.metadata?.wallet === 'paypal') {
        return {
          primaryGatewayCode: 'PAYPAL',
          fallbackChain: ['STRIPE', 'CHECKOUT'],
          reason: 'PayPal wallet APM rail selected',
          ruleMatched: 'RULE_PAYPAL_WALLET',
          require3DS: false,
        };
      }
    }

    // 2. Card BIN and Regional Analysis
    const binInfo = this.binLookup.lookup(request.cardDetails?.bin || request.cardDetails?.cardNumber);
    const isEeaOrUk = ['GB', 'DE', 'FR', 'IT', 'ES', 'NL', 'SE'].includes(binInfo.countryCode);
    const isCreatorPlatform = request.metadata?.applicationType === 'creator_platform';

    let initialChain: string[] = [];
    let ruleMatched = 'RULE_DEFAULT_GLOBAL';
    let reason = 'Default multi-acquirer global cascade';

    if (isCreatorPlatform) {
      // High-conversion creator/media routing: CCBILL -> CHECKOUT -> STRIPE -> NUVEI
      initialChain = ['CCBILL', 'CHECKOUT', 'STRIPE', 'NUVEI'];
      ruleMatched = 'RULE_CREATOR_HIGH_CONVERSION';
      reason = 'High-conversion creator platform routing with fallback cascade';
    } else if (isEeaOrUk) {
      // European domestic routing: CHECKOUT (EU licensed) -> STRIPE -> NUVEI
      initialChain = ['CHECKOUT', 'STRIPE', 'NUVEI'];
      ruleMatched = 'RULE_EUROPE_DOMESTIC';
      reason = 'European domestic card routing to maximize bank authorization';
    } else {
      // US and Rest of World: STRIPE -> CHECKOUT -> NUVEI
      initialChain = ['STRIPE', 'CHECKOUT', 'NUVEI', 'MOCK'];
      ruleMatched = 'RULE_GLOBAL_REST_OF_WORLD';
      reason = 'Global Tier-1 card routing with automatic failovers';
    }

    // 3. Circuit Breaker Filtering: Skip unhealthy gateways
    const healthyChain = initialChain.filter(code => this.circuitBreaker.isHealthy(code));
    
    // If all are unhealthy (edge case), fallback to first configured
    const finalChain = healthyChain.length > 0 ? healthyChain : initialChain;
    const primaryGatewayCode = finalChain[0];
    const fallbackChain = finalChain.slice(1);

    this.logger.log(`[SmartRouting] Matched ${ruleMatched}: Primary=${primaryGatewayCode}, Fallbacks=[${fallbackChain.join(', ')}]`);

    return {
      primaryGatewayCode,
      fallbackChain,
      reason,
      ruleMatched,
      require3DS: isEeaOrUk && request.amount > 30, // PSD2 SCA mandate
    };
  }
}
