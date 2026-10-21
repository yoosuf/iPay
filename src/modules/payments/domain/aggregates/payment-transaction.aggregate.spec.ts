import { PaymentTransactionAggregate } from './payment-transaction.aggregate';
import { CardSummaryVO } from '../value-objects/card-summary.value-object';
import {
  TransactionInitiatedDomainEvent,
  TransactionCapturedDomainEvent,
  TransactionDeclinedDomainEvent,
  TransactionCascadedDomainEvent,
} from '../events/payment-domain-events';

describe('PaymentTransactionAggregate (DDD)', () => {
  it('should initialize transaction in INITIATED state and record initiated event', () => {
    const aggregate = PaymentTransactionAggregate.createInitiated({
      id: 'tx-123',
      tenantId: 'tenant-1',
      merchantAccountId: 'ma-1',
      reference: 'ORDER-2026-001',
      amount: 100.0,
      currency: 'USD',
      channel: 'WEB_PAY',
      initialGateway: 'STRIPE',
      idempotencyKey: 'idemp-001',
    });

    expect(aggregate.id).toBe('tx-123');
    expect(aggregate.status).toBe('INITIATED');
    expect(aggregate.money.amount).toBe(100.0);
    expect(aggregate.money.currency).toBe('USD');
    expect(aggregate.reference.value).toBe('ORDER-2026-001');

    const events = aggregate.pullDomainEvents();
    expect(events.length).toBe(1);
    expect(events[0].eventName).toBe(TransactionInitiatedDomainEvent.EVENT_NAME);
  });

  it('should transition to CAPTURED, update gateway, and record captured domain event', () => {
    const aggregate = PaymentTransactionAggregate.createInitiated({
      id: 'tx-123',
      tenantId: 'tenant-1',
      merchantAccountId: 'ma-1',
      reference: 'ORDER-2026-001',
      amount: 100.0,
      currency: 'USD',
      channel: 'WEB_PAY',
      initialGateway: 'STRIPE',
    });
    aggregate.pullDomainEvents(); // drain initial event

    const cardSummary = new CardSummaryVO({
      brand: 'VISA',
      last4: '4242',
      expMonth: '12',
      expYear: '2028',
    });

    aggregate.capture({
      gatewayCode: 'STRIPE',
      gatewayTransactionId: 'ch_test_stripe_123',
      authorizationCode: 'AUTH-999',
      cardSummary,
    });

    expect(aggregate.status).toBe('CAPTURED');
    expect(aggregate.gatewayTransactionId).toBe('ch_test_stripe_123');
    expect(aggregate.authorizationCode).toBe('AUTH-999');
    expect(aggregate.cardSummary?.last4).toBe('4242');

    const events = aggregate.pullDomainEvents();
    expect(events.length).toBe(1);
    expect(events[0].eventName).toBe(TransactionCapturedDomainEvent.EVENT_NAME);
  });

  it('should transition to DECLINED and record declined domain event', () => {
    const aggregate = PaymentTransactionAggregate.createInitiated({
      id: 'tx-123',
      tenantId: 'tenant-1',
      merchantAccountId: 'ma-1',
      reference: 'ORDER-2026-001',
      amount: 50.0,
      currency: 'USD',
      channel: 'WEB_PAY',
      initialGateway: 'CHECKOUT',
    });
    aggregate.pullDomainEvents();

    aggregate.decline({
      gatewayCode: 'CHECKOUT',
      errorCode: 'INSUFFICIENT_FUNDS',
      errorMessage: 'Customer card has insufficient funds',
      isCascadable: false,
    });

    expect(aggregate.status).toBe('DECLINED');
    expect(aggregate.errorCode).toBe('INSUFFICIENT_FUNDS');

    const events = aggregate.pullDomainEvents();
    expect(events.length).toBe(1);
    expect(events[0].eventName).toBe(TransactionDeclinedDomainEvent.EVENT_NAME);
  });

  it('should record cascade attempts and emit cascade domain event', () => {
    const aggregate = PaymentTransactionAggregate.createInitiated({
      id: 'tx-123',
      tenantId: 'tenant-1',
      merchantAccountId: 'ma-1',
      reference: 'ORDER-2026-001',
      amount: 75.0,
      currency: 'USD',
      channel: 'WEB_PAY',
      initialGateway: 'CHECKOUT',
    });
    aggregate.pullDomainEvents();

    // Attempt 1: soft decline
    aggregate.recordCascadeAttempt({
      attemptNumber: 1,
      gatewayCode: 'CHECKOUT',
      status: 'DECLINED',
      normalizedErrorCode: 'INSUFFICIENT_FUNDS_OR_SOFT_DECLINE',
      latencyMs: 120,
    });

    expect(aggregate.cascadeAttempts.length).toBe(1);

    // Attempt 2: cascaded to NUVEI
    aggregate.recordCascadeAttempt({
      attemptNumber: 2,
      gatewayCode: 'NUVEI',
      status: 'CAPTURED',
      latencyMs: 95,
    });

    expect(aggregate.cascadeAttempts.length).toBe(2);

    const events = aggregate.pullDomainEvents();
    expect(events.length).toBe(1);
    expect(events[0].eventName).toBe(TransactionCascadedDomainEvent.EVENT_NAME);
  });

  it('should reject invalid state transitions according to FSM', () => {
    const aggregate = PaymentTransactionAggregate.createInitiated({
      id: 'tx-123',
      tenantId: 'tenant-1',
      merchantAccountId: 'ma-1',
      reference: 'ORDER-2026-001',
      amount: 50.0,
      currency: 'USD',
      channel: 'WEB_PAY',
      initialGateway: 'STRIPE',
    });

    aggregate.capture({
      gatewayCode: 'STRIPE',
      gatewayTransactionId: 'ch_123',
    });

    // Trying to decline an already CAPTURED transaction should throw invalid transition
    expect(() =>
      aggregate.decline({
        gatewayCode: 'STRIPE',
        errorCode: 'INVALID',
        errorMessage: 'Should fail',
        isCascadable: false,
      }),
    ).toThrow('Illegal transaction state transition');
  });
});
