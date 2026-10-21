import { CascadingOrchestratorService } from './cascading-orchestrator.service';
import { SmartRoutingService } from './smart-routing.service';
import { BinLookupService } from './bin-lookup.service';
import { CircuitBreakerService } from './circuit-breaker.service';
import { PaymentGatewayFactory } from '../gateways/factory/payment-gateway.factory';
import { MockGatewayAdapter } from '../gateways/adapters/mock/mock-gateway.adapter';
import {
  StripeGatewayAdapter,
  PayPalGatewayAdapter,
  CheckoutGatewayAdapter,
  NuveiGatewayAdapter,
  CCBillGatewayAdapter,
  PixGatewayAdapter,
  CryptoGatewayAdapter,
} from '../gateways/adapters/global/global-adapters';

describe('CascadingOrchestratorService (Never-Be-A-Blocker Engine)', () => {
  let orchestrator: CascadingOrchestratorService;
  let factory: PaymentGatewayFactory;
  let smartRouting: SmartRoutingService;
  let circuitBreaker: CircuitBreakerService;

  beforeEach(() => {
    circuitBreaker = new CircuitBreakerService();
    const binLookup = new BinLookupService();
    smartRouting = new SmartRoutingService(binLookup, circuitBreaker);

    factory = new PaymentGatewayFactory(
      new MockGatewayAdapter(),
      new StripeGatewayAdapter(),
      new PayPalGatewayAdapter(),
      new CheckoutGatewayAdapter(),
      new NuveiGatewayAdapter(),
      new CCBillGatewayAdapter(),
      new PixGatewayAdapter(),
      new CryptoGatewayAdapter(),
    );

    orchestrator = new CascadingOrchestratorService(
      smartRouting,
      factory,
      circuitBreaker,
    );
  });

  it('should capture directly on primary gateway when primary succeeds', async () => {
    const res = await orchestrator.executeCharge({
      transactionReference: 'TX-DIRECT-01',
      amount: 100.0, // Ends in .00 -> success on Checkout
      currency: 'USD',
      channel: 'WEB_PAY',
      cardDetails: { cardNumber: '4242424242424242' },
    });

    expect(res.success).toBe(true);
    expect(res.status).toBe('CAPTURED');
    expect(res.routingSummary.initialGateway).toBe('CHECKOUT');
    expect(res.routingSummary.finalGateway).toBe('CHECKOUT');
    expect(res.routingSummary.cascaded).toBe(false);
    expect(res.routingSummary.cascadeAttemptsCount).toBe(1);
  });

  it('should cascade to secondary acquirer (Nuvei) when primary (Checkout) returns soft decline (05 Do Not Honor)', async () => {
    const res = await orchestrator.executeCharge({
      transactionReference: 'TX-CASCADE-01',
      amount: 49.05, // Ends in .05 -> Checkout returns 20005 soft decline
      currency: 'USD',
      channel: 'WEB_PAY',
      cardDetails: { cardNumber: '4242424242424242' },
    });

    // CRITICAL: Customer was NOT blocked! The engine auto-cascaded and captured!
    expect(res.success).toBe(true);
    expect(res.status).toBe('CAPTURED');
    expect(res.routingSummary.initialGateway).toBe('CHECKOUT');
    expect(res.routingSummary.finalGateway).toBe('NUVEI'); // Successfully captured via Nuvei!
    expect(res.routingSummary.cascaded).toBe(true);
    expect(res.routingSummary.cascadeAttemptsCount).toBe(3);
    expect(res.routingSummary.message).toContain('successfully captured via secondary acquirer');
  });

  it('should stop cascading when gateway returns hard decline (e.g. invalid card number)', async () => {
    const mockAdapter = factory.getAdapter('MOCK') as MockGatewayAdapter;
    const res = await mockAdapter.sale({
      transactionReference: 'TX-HARD-01',
      amount: 10.14, // Ends in .14 -> hard decline
      currency: 'USD',
      channel: 'WEB_PAY',
    });

    expect(res.isCascadable).toBe(false);
    expect(res.normalizedErrorCode).toBe('INVALID_CARD_NUMBER');
  });
});
