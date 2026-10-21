import { Money } from '../../../payments/domain/value-objects/money.value-object';
import { SubscriptionStatus } from '../../entities/subscription.entity';

export class SubscriptionCreatedDomainEvent {
  static readonly EVENT_NAME = 'subscription.created';
  constructor(
    public readonly subscriptionId: string,
    public readonly tenantId: string,
    public readonly customerReference: string,
    public readonly planCode: string,
    public readonly amount: Money,
    public readonly nextBillingAt: Date,
    public readonly occurredAt: Date = new Date(),
  ) {}
}

export class SubscriptionRenewedDomainEvent {
  static readonly EVENT_NAME = 'subscription.renewed';
  constructor(
    public readonly subscriptionId: string,
    public readonly tenantId: string,
    public readonly planCode: string,
    public readonly amount: Money,
    public readonly nextBillingAt: Date,
    public readonly occurredAt: Date = new Date(),
  ) {}
}

export class SubscriptionPastDueDomainEvent {
  static readonly EVENT_NAME = 'subscription.past_due';
  constructor(
    public readonly subscriptionId: string,
    public readonly tenantId: string,
    public readonly planCode: string,
    public readonly dunningAttempts: number,
    public readonly nextRetryAt?: Date,
    public readonly occurredAt: Date = new Date(),
  ) {}
}

export class SubscriptionUnpaidDomainEvent {
  static readonly EVENT_NAME = 'subscription.unpaid';
  constructor(
    public readonly subscriptionId: string,
    public readonly tenantId: string,
    public readonly planCode: string,
    public readonly totalAttempts: number,
    public readonly occurredAt: Date = new Date(),
  ) {}
}

export class SubscriptionCanceledDomainEvent {
  static readonly EVENT_NAME = 'subscription.canceled';
  constructor(
    public readonly subscriptionId: string,
    public readonly tenantId: string,
    public readonly planCode: string,
    public readonly previousStatus: SubscriptionStatus,
    public readonly reason?: string,
    public readonly occurredAt: Date = new Date(),
  ) {}
}
