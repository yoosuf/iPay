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

  it('should route European cards to Checkout EU domestic licensed gateway with Nuvei fallback', () => {
    const plan = routingService.resolveRoutingPlan({
      channel: 'WEB_PAY',
      amount: 49.99,
      currency: 'EUR',
      transactionReference: 'TX-EU-01',
      cardDetails: { bin: '424242' }, // UK/EU
    });

    expect(plan.ruleMatched).toBe('RULE_EUROPE_DOMESTIC');
    expect(plan.primaryGatewayCode).toBe('CHECKOUT');
    expect(plan.fallbackChain).toContain('NUVEI');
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
    expect(plan.fallbackChain).toContain('NUVEI');
  });

  it('should route instant BRL requests to Pix rail', () => {
    const plan = routingService.resolveRoutingPlan({
      channel: 'APM_INSTANT',
      amount: 150.0,
      currency: 'BRL',
      transactionReference: 'TX-PIX-01',
      billingCountry: 'BR',
    });

    expect(plan.primaryGatewayCode).toBe('PIX');
  });

  it('should automatically bypass tripped gateway when circuit breaker is OPEN', () => {
    circuitBreaker.trip('CHECKOUT'); // Checkout is down

    const plan = routingService.resolveRoutingPlan({
      channel: 'WEB_PAY',
      amount: 50.0,
      currency: 'EUR',
      transactionReference: 'TX-FAILOVER-01',
      cardDetails: { bin: '424242' },
    });

    // Instead of CHECKOUT, Nuvei is promoted to primary!
    expect(plan.primaryGatewayCode).toBe('NUVEI');
  });
});
