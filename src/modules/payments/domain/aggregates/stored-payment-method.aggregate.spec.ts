import { StoredPaymentMethodAggregate } from './stored-payment-method.aggregate';
import { CardSummary } from '../value-objects/card-summary.value-object';
import { PaymentMethodTokenizedDomainEvent } from '../events/payment-domain-events';

describe('StoredPaymentMethodAggregate (DDD Tokenization Invariants)', () => {
  it('should initialize stored payment method with PCI-DSS masked CardSummary', () => {
    const cardSummary = CardSummary.fromTokenizedCard({
      last4: '4242',
      brand: 'VISA',
      expiryMonth: 12,
      expiryYear: 2029,
    });

    const token = StoredPaymentMethodAggregate.create({
      tenantId: 'tenant-1',
      customerReference: 'CUST-007',
      gatewayToken: 'tok_stripe_123',
      cardSummary,
      isDefault: true,
    });

    expect(token.customerReference).toBe('CUST-007');
    expect(token.gatewayToken).toBe('tok_stripe_123');
    expect(token.cardSummary.last4).toBe('4242');
    expect(token.cardSummary.brand).toBe('VISA');
    expect(token.isDefault).toBe(true);
    expect(token.isRevoked).toBe(false);
    expect(token.domainEvents.some((e) => e instanceof PaymentMethodTokenizedDomainEvent)).toBe(true);
  });

  it('should allow setting default, unsetting default, and revocation', () => {
    const cardSummary = CardSummary.fromTokenizedCard({
      last4: '1111',
      brand: 'MASTERCARD',
    });

    const token = StoredPaymentMethodAggregate.create({
      tenantId: 'tenant-1',
      customerReference: 'CUST-008',
      gatewayToken: 'tok_stripe_456',
      cardSummary,
      isDefault: false,
    });

    token.setDefault();
    expect(token.isDefault).toBe(true);

    token.unsetDefault();
    expect(token.isDefault).toBe(false);

    token.revoke();
    expect(token.isRevoked).toBe(true);
    expect(token.isDefault).toBe(false);

    expect(() => token.setDefault()).toThrow('Cannot set a revoked payment method as default');
  });

  it('should throw if gatewayToken or customerReference is empty', () => {
    const cardSummary = CardSummary.fromTokenizedCard({ last4: '4242', brand: 'VISA' });

    expect(() =>
      StoredPaymentMethodAggregate.create({
        tenantId: 'tenant-1',
        customerReference: '',
        gatewayToken: 'tok_123',
        cardSummary,
      }),
    ).toThrow('Customer reference cannot be empty');

    expect(() =>
      StoredPaymentMethodAggregate.create({
        tenantId: 'tenant-1',
        customerReference: 'CUST-1',
        gatewayToken: '',
        cardSummary,
      }),
    ).toThrow('gatewayToken cannot be empty');
  });
});
