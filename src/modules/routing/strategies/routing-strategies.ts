import { Injectable } from '@nestjs/common';
import {
  GatewaySaleRequest,
} from '../../gateways/interfaces/payment-gateway-adapter.interface';
import { RoutingPlan } from '../smart-routing.service';
import { IRoutingRuleStrategy } from './routing-rule.strategy';
import { BinLookupService } from '../bin-lookup.service';
import { CircuitBreakerService } from '../circuit-breaker.service';

/**
 * Strategy 0: Explicit Provider Override
 */
@Injectable()
export class ExplicitProviderStrategy implements IRoutingRuleStrategy {
  readonly priority = 0;

  canHandle(request: GatewaySaleRequest): boolean {
    return Boolean(request.metadata?.preferredGateway);
  }

  resolve(request: GatewaySaleRequest): RoutingPlan {
    const preferredGateway = (request.metadata?.preferredGateway as string).toUpperCase();
    return {
      primaryGatewayCode: preferredGateway,
      fallbackChain: ['STRIPE', 'CHECKOUT', 'NUVEI'].filter((g) => g !== preferredGateway),
      reason: `Explicit gateway preference specified: ${preferredGateway}`,
      ruleMatched: 'RULE_EXPLICIT_PROVIDER',
      require3DS: false,
    };
  }
}

/**
 * Strategy 1: Digital Wallets (Apple Pay & Google Pay) with Built-in SCA Exemption
 */
@Injectable()
export class DigitalWalletStrategy implements IRoutingRuleStrategy {
  readonly priority = 10;

  constructor(private readonly circuitBreaker: CircuitBreakerService) {}

  canHandle(request: GatewaySaleRequest): boolean {
    return request.channel === 'DIGITAL_WALLET' || Boolean(request.digitalWallet);
  }

  resolve(request: GatewaySaleRequest): RoutingPlan {
    const walletType =
      request.digitalWallet?.walletType ||
      (request.metadata?.walletType as string)?.toUpperCase();

    const initialChain = ['STRIPE', 'CHECKOUT', 'NUVEI'];
    const healthyChain = initialChain.filter((c) => this.circuitBreaker.isHealthy(c));
    const finalChain = healthyChain.length > 0 ? healthyChain : initialChain;

    const isApplePay = walletType === 'APPLE_PAY';

    return {
      primaryGatewayCode: finalChain[0],
      fallbackChain: finalChain.slice(1),
      reason: isApplePay
        ? 'Apple Pay biometric tokenized payment with built-in SCA liability shift'
        : 'Google Pay cryptographic wallet payment with built-in SCA liability shift',
      ruleMatched: isApplePay
        ? 'RULE_DIGITAL_WALLET_APPLE_PAY'
        : 'RULE_DIGITAL_WALLET_GOOGLE_PAY',
      require3DS: false, // Biometric authentication fulfills SCA mandates
    };
  }
}

/**
 * Strategy 2: Direct Crypto Stablecoins (USDT / USDC)
 */
@Injectable()
export class CryptoDirectStrategy implements IRoutingRuleStrategy {
  readonly priority = 20;

  canHandle(request: GatewaySaleRequest): boolean {
    return request.channel === 'CRYPTO';
  }

  resolve(): RoutingPlan {
    return {
      primaryGatewayCode: 'CRYPTO',
      fallbackChain: [],
      reason: 'Direct crypto stablecoin rail requested',
      ruleMatched: 'RULE_CRYPTO_DIRECT',
      require3DS: false,
    };
  }
}

/**
 * Strategy 3: Brazil Pix Instant Bank Rail (0% Chargeback)
 */
@Injectable()
export class PixInstantStrategy implements IRoutingRuleStrategy {
  readonly priority = 30;

  canHandle(request: GatewaySaleRequest): boolean {
    return (
      request.channel === 'APM_INSTANT' &&
      (request.currency === 'BRL' || request.billingCountry === 'BR')
    );
  }

  resolve(): RoutingPlan {
    return {
      primaryGatewayCode: 'PIX',
      fallbackChain: ['CHECKOUT', 'STRIPE'],
      reason: 'Brazil instant Pix rail selected',
      ruleMatched: 'RULE_BRAZIL_PIX',
      require3DS: false,
    };
  }
}

/**
 * Strategy 4: High-Conversion Creator Platform Routing
 */
@Injectable()
export class CreatorPlatformStrategy implements IRoutingRuleStrategy {
  readonly priority = 40;

  constructor(private readonly circuitBreaker: CircuitBreakerService) {}

  canHandle(request: GatewaySaleRequest): boolean {
    return request.metadata?.applicationType === 'creator_platform';
  }

  resolve(): RoutingPlan {
    const initialChain = ['CCBILL', 'CHECKOUT', 'STRIPE', 'NUVEI'];
    const healthyChain = initialChain.filter((c) => this.circuitBreaker.isHealthy(c));
    const finalChain = healthyChain.length > 0 ? healthyChain : initialChain;

    return {
      primaryGatewayCode: finalChain[0],
      fallbackChain: finalChain.slice(1),
      reason: 'High-conversion creator platform routing with fallback cascade',
      ruleMatched: 'RULE_CREATOR_HIGH_CONVERSION',
      require3DS: false,
    };
  }
}

/**
 * Strategy 5: European Domestic Licensed Card Routing
 */
@Injectable()
export class RegionalDomesticStrategy implements IRoutingRuleStrategy {
  readonly priority = 50;
  private readonly EEA_UK_COUNTRIES = ['GB', 'DE', 'FR', 'IT', 'ES', 'NL', 'SE'];

  constructor(
    private readonly binLookup: BinLookupService,
    private readonly circuitBreaker: CircuitBreakerService,
  ) {}

  canHandle(request: GatewaySaleRequest): boolean {
    const binInfo = this.binLookup.lookup(
      request.cardDetails?.bin || request.cardDetails?.cardNumber,
    );
    return this.EEA_UK_COUNTRIES.includes(binInfo.countryCode);
  }

  resolve(request: GatewaySaleRequest): RoutingPlan {
    const initialChain = ['CHECKOUT', 'STRIPE', 'NUVEI'];
    const healthyChain = initialChain.filter((c) => this.circuitBreaker.isHealthy(c));
    const finalChain = healthyChain.length > 0 ? healthyChain : initialChain;

    return {
      primaryGatewayCode: finalChain[0],
      fallbackChain: finalChain.slice(1),
      reason: 'European domestic card routing to maximize bank authorization',
      ruleMatched: 'RULE_EUROPE_DOMESTIC',
      require3DS: request.amount > 30, // PSD2 SCA mandate for transactions > 30 EUR
    };
  }
}

/**
 * Strategy 6: Rest of World Tier-1 Global Fallback
 */
@Injectable()
export class GlobalDefaultStrategy implements IRoutingRuleStrategy {
  readonly priority = 100;

  constructor(private readonly circuitBreaker: CircuitBreakerService) {}

  canHandle(): boolean {
    return true; // Catch-all default
  }

  resolve(request: GatewaySaleRequest): RoutingPlan {
    // PayPal Wallet APM check
    if (request.channel === 'APM_INSTANT' && request.metadata?.wallet === 'paypal') {
      return {
        primaryGatewayCode: 'PAYPAL',
        fallbackChain: ['STRIPE', 'CHECKOUT'],
        reason: 'PayPal wallet APM rail selected',
        ruleMatched: 'RULE_PAYPAL_WALLET',
        require3DS: false,
      };
    }

    const initialChain = ['STRIPE', 'CHECKOUT', 'NUVEI', 'MOCK'];
    const healthyChain = initialChain.filter((c) => this.circuitBreaker.isHealthy(c));
    const finalChain = healthyChain.length > 0 ? healthyChain : initialChain;

    return {
      primaryGatewayCode: finalChain[0],
      fallbackChain: finalChain.slice(1),
      reason: 'Global Tier-1 card routing with automatic failovers',
      ruleMatched: 'RULE_GLOBAL_REST_OF_WORLD',
      require3DS: false,
    };
  }
}
