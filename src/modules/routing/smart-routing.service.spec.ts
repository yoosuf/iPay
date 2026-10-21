import { SmartRoutingService } from './smart-routing.service';
import { BinLookupService } from './bin-lookup.service';
import { CircuitBreakerService } from './circuit-breaker.service';

describe('SmartRoutingService', () => {
  let routingService: SmartRoutingService;
  let binLookup: BinLookupService;
  let circuitBreaker: CircuitBreakerService;

  beforeEach(() => {
    binLookup = new BinLookupService();
    circuitBreaker = new CircuitBreakerService();
    routingService = new SmartRoutingService(binLookup, circuitBreaker);
  });

  it('should route US and global cards to Stripe as primary', () => {
    const plan = routingService.resolveRoutingPlan({
      channel: 'WEB_PAY',
      amount: 49.99,
      currency: 'USD',
      transactionReference: 'TX-US-01',
      cardDetails: { bin: '400000' }, // US Visa
    });

    expect(plan.primaryGatewayCode).toBe('STRIPE');
    expect(plan.fallbackChain).toContain('CHECKOUT');
    expect(plan.fallbackChain).toContain('NUVEI');
  });

  it('should route to PayPal wallet when requested', () => {
    const plan = routingService.resolveRoutingPlan({
      channel: 'APM_INSTANT',
      amount: 30.00,
      currency: 'USD',
      transactionReference: 'TX-PAYPAL-01',
      metadata: { wallet: 'paypal' },
    });

    expect(plan.primaryGatewayCode).toBe('PAYPAL');
    expect(plan.ruleMatched).toBe('RULE_PAYPAL_WALLET');
  });

  it('should dynamically support future providers like ADYEN or SQUARE via preferredGateway', () => {
    const plan = routingService.resolveRoutingPlan({
      channel: 'WEB_PAY',
      amount: 100.0,
      currency: 'EUR',
      transactionReference: 'TX-ADYEN-01',
      metadata: { preferredGateway: 'ADYEN' },
    });

    expect(plan.primaryGatewayCode).toBe('ADYEN');
    expect(plan.fallbackChain).toContain('STRIPE');
    expect(plan.fallbackChain).toContain('CHECKOUT');
    expect(plan.ruleMatched).toBe('RULE_EXPLICIT_PROVIDER');
  });

  it('should route European cards to Checkout EU domestic licensed gateway with Stripe fallback', () => {
    const plan = routingService.resolveRoutingPlan({
      channel: 'WEB_PAY',
      amount: 49.99,
      currency: 'EUR',
      transactionReference: 'TX-EU-01',
      cardDetails: { bin: '424242' }, // UK/EU
    });

    expect(plan.ruleMatched).toBe('RULE_EUROPE_DOMESTIC');
    expect(plan.primaryGatewayCode).toBe('CHECKOUT');
    expect(plan.fallbackChain).toContain('STRIPE');
  });

  it('should route creator platform transactions to CCBill high-conversion chain', () => {
    const plan = routingService.resolveRoutingPlan({
      channel: 'WEB_PAY',
      amount: 19.99,
      currency: 'USD',
      transactionReference: 'TX-CREATOR-01',
      metadata: { applicationType: 'creator_platform' },
    });

    expect(plan.ruleMatched).toBe('RULE_CREATOR_HIGH_CONVERSION');
    expect(plan.primaryGatewayCode).toBe('CCBILL');
    expect(plan.fallbackChain).toContain('CHECKOUT');
    expect(plan.fallbackChain).toContain('STRIPE');
  });

  it('should route Apple Pay digital wallet to Tier-1 acquirers with built-in SCA exemption', () => {
    const plan = routingService.resolveRoutingPlan({
      channel: 'DIGITAL_WALLET',
      amount: 89.99,
      currency: 'USD',
      transactionReference: 'TX-APPLEPAY-01',
      digitalWallet: {
        walletType: 'APPLE_PAY',
        token: 'tok_apple_pay_sample',
        dpanLast4: '1234',
      },
    });

    expect(plan.ruleMatched).toBe('RULE_DIGITAL_WALLET_APPLE_PAY');
    expect(plan.primaryGatewayCode).toBe('STRIPE');
    expect(plan.fallbackChain).toContain('CHECKOUT');
    expect(plan.fallbackChain).toContain('NUVEI');
    expect(plan.require3DS).toBe(false); // Biometric authentication satisfies SCA
  });

  it('should route Google Pay digital wallet to Tier-1 acquirers with built-in SCA exemption', () => {
    const plan = routingService.resolveRoutingPlan({
      channel: 'DIGITAL_WALLET',
      amount: 45.0,
      currency: 'EUR',
      transactionReference: 'TX-GPAY-01',
      digitalWallet: {
        walletType: 'GOOGLE_PAY',
        token: 'tok_gpay_sample',
        dpanLast4: '5678',
      },
    });

    expect(plan.ruleMatched).toBe('RULE_DIGITAL_WALLET_GOOGLE_PAY');
    expect(plan.primaryGatewayCode).toBe('STRIPE');
    expect(plan.fallbackChain).toContain('CHECKOUT');
    expect(plan.fallbackChain).toContain('NUVEI');
    expect(plan.require3DS).toBe(false);
  });
});
