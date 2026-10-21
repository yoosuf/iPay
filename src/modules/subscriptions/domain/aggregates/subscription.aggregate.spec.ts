import { SubscriptionAggregate } from './subscription.aggregate';
import { SubscriptionStatus } from '../../entities/subscription.entity';
import { Money } from '../../../payments/domain/value-objects/money.value-object';
import { ExponentialBackoffDunningStrategy } from '../strategies/exponential-backoff-dunning.strategy';
import {
  SubscriptionRenewedDomainEvent,
  SubscriptionPastDueDomainEvent,
  SubscriptionUnpaidDomainEvent,
  SubscriptionCanceledDomainEvent,
} from '../events/subscription-domain-events';

describe('SubscriptionAggregate (DDD Lifecycle & Dunning Invariants)', () => {
  const dunningStrategy = new ExponentialBackoffDunningStrategy();

  it('should initialize active subscription with next billing date', () => {
    const sub = SubscriptionAggregate.create({
      tenantId: 'tenant-1',
      merchantAccountCode: 'MA_CREATOR_ALICE',
      customerReference: 'CUST-999',
      planCode: 'TIER_GOLD',
      amount: new Money(29.99, 'USD'),
      interval: 'MONTHLY',
    });

    expect(sub.status).toBe(SubscriptionStatus.ACTIVE);
    expect(sub.amount.amount).toBe(29.99);
    expect(sub.dunningAttempts).toBe(0);
    expect(sub.nextBillingAt).toBeDefined();
    expect(sub.domainEvents.length).toBe(1);
  });

  it('should advance billing cycle and reset dunning attempts on billing success', () => {
    const sub = SubscriptionAggregate.create({
      tenantId: 'tenant-1',
      merchantAccountCode: 'MA_CREATOR_ALICE',
      customerReference: 'CUST-999',
      planCode: 'TIER_GOLD',
      amount: new Money(29.99, 'USD'),
    });

    const initialBillingDate = sub.nextBillingAt;
    sub.recordBillingSuccess();

    expect(sub.status).toBe(SubscriptionStatus.ACTIVE);
    expect(sub.dunningAttempts).toBe(0);
    expect(sub.nextBillingAt.getTime()).toBeGreaterThan(initialBillingDate.getTime());
    expect(sub.domainEvents.some((e) => e instanceof SubscriptionRenewedDomainEvent)).toBe(true);
  });

  it('should transition through dunning retry stages on failure and expire when retries exhausted', () => {
    const sub = SubscriptionAggregate.create({
      tenantId: 'tenant-1',
      merchantAccountCode: 'MA_CREATOR_ALICE',
      customerReference: 'CUST-999',
      planCode: 'TIER_GOLD',
      amount: new Money(29.99, 'USD'),
    });

    // Attempt 1: +24h -> PAST_DUE
    sub.recordBillingFailure(dunningStrategy);
    expect(sub.status).toBe(SubscriptionStatus.PAST_DUE);
    expect(sub.dunningAttempts).toBe(1);
    expect(sub.domainEvents.some((e) => e instanceof SubscriptionPastDueDomainEvent)).toBe(true);

    // Attempt 2: +48h -> PAST_DUE
    sub.recordBillingFailure(dunningStrategy);
    expect(sub.status).toBe(SubscriptionStatus.PAST_DUE);
    expect(sub.dunningAttempts).toBe(2);

    // Attempt 3: +72h -> PAST_DUE
    sub.recordBillingFailure(dunningStrategy);
    expect(sub.status).toBe(SubscriptionStatus.PAST_DUE);
    expect(sub.dunningAttempts).toBe(3);

    // Attempt 4: +120h -> PAST_DUE
    sub.recordBillingFailure(dunningStrategy);
    expect(sub.status).toBe(SubscriptionStatus.PAST_DUE);
    expect(sub.dunningAttempts).toBe(4);

    // Attempt 5: Exhausted (max 4) -> EXPIRED / UNPAID
    sub.recordBillingFailure(dunningStrategy);
    expect(sub.status).toBe(SubscriptionStatus.EXPIRED);
    expect(sub.domainEvents.some((e) => e instanceof SubscriptionUnpaidDomainEvent)).toBe(true);
  });

  it('should allow cancellation and prevent further actions', () => {
    const sub = SubscriptionAggregate.create({
      tenantId: 'tenant-1',
      merchantAccountCode: 'MA_CREATOR_ALICE',
      customerReference: 'CUST-999',
      planCode: 'TIER_GOLD',
      amount: new Money(29.99, 'USD'),
    });

    sub.cancel('User requested cancellation');
    expect(sub.status).toBe(SubscriptionStatus.CANCELED);
    expect(sub.domainEvents.some((e) => e instanceof SubscriptionCanceledDomainEvent)).toBe(true);

    expect(() => sub.cancel()).toThrow('already canceled');
    expect(() => sub.recordBillingSuccess()).toThrow('Cannot bill a canceled subscription');
  });
});
