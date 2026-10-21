import { v4 as uuidv4 } from 'uuid';
import { SubscriptionStatus } from '../../entities/subscription.entity';
import { Money } from '../../../payments/domain/value-objects/money.value-object';
import { BillingCycle, BillingInterval } from '../value-objects/billing-cycle.value-object';
import { IDunningStrategy } from '../strategies/dunning-strategy.interface';
import {
  SubscriptionCreatedDomainEvent,
  SubscriptionRenewedDomainEvent,
  SubscriptionPastDueDomainEvent,
  SubscriptionUnpaidDomainEvent,
  SubscriptionCanceledDomainEvent,
} from '../events/subscription-domain-events';

export class SubscriptionAggregate {
  private _status: SubscriptionStatus;
  private _dunningAttempts: number;
  private _nextBillingAt: Date;
  private _storedPaymentMethodToken?: string;
  private readonly _domainEvents: unknown[] = [];

  constructor(
    public readonly id: string,
    public readonly tenantId: string,
    public readonly merchantAccountCode: string,
    public readonly customerReference: string,
    public readonly planCode: string,
    public readonly amount: Money,
    public readonly billingCycle: BillingCycle,
    status: SubscriptionStatus = SubscriptionStatus.ACTIVE,
    dunningAttempts = 0,
    nextBillingAt?: Date,
    storedPaymentMethodToken?: string,
    public readonly createdAt: Date = new Date(),
  ) {
    if (amount.amount <= 0) {
      throw new Error(`Subscription amount must be positive (> 0), got: ${amount.amount}`);
    }
    this._status = status;
    this._dunningAttempts = dunningAttempts;
    this._nextBillingAt = nextBillingAt ?? billingCycle.computeNextBillingDate(createdAt);
    this._storedPaymentMethodToken = storedPaymentMethodToken;
  }

  get status(): SubscriptionStatus {
    return this._status;
  }

  get dunningAttempts(): number {
    return this._dunningAttempts;
  }

  get nextBillingAt(): Date {
    return this._nextBillingAt;
  }

  get storedPaymentMethodToken(): string | undefined {
    return this._storedPaymentMethodToken;
  }

  get domainEvents(): ReadonlyArray<unknown> {
    return Object.freeze([...this._domainEvents]);
  }

  clearDomainEvents(): void {
    this._domainEvents.length = 0;
  }

  updatePaymentMethod(token: string): void {
    if (!token || token.trim().length === 0) {
      throw new Error('Payment method token cannot be empty');
    }
    this._storedPaymentMethodToken = token.trim();
  }

  /**
   * Records a successful recurring billing charge.
   * Resets dunning counters and advances the next billing date.
   */
  recordBillingSuccess(): void {
    if (this._status === SubscriptionStatus.CANCELED) {
      throw new Error('Cannot bill a canceled subscription');
    }

    this._status = SubscriptionStatus.ACTIVE;
    this._dunningAttempts = 0;
    this._nextBillingAt = this.billingCycle.computeNextBillingDate(this._nextBillingAt || new Date());

    this._domainEvents.push(
      new SubscriptionRenewedDomainEvent(
        this.id,
        this.tenantId,
        this.planCode,
        this.amount,
        this._nextBillingAt,
      ),
    );
  }

  /**
   * Records a failed recurring billing charge.
   * Evaluates the dunning strategy: either schedules a retry or marks as EXPIRED/UNPAID.
   */
  recordBillingFailure(dunningStrategy: IDunningStrategy): void {
    if (this._status === SubscriptionStatus.CANCELED) {
      return;
    }

    const decision = dunningStrategy.calculateNextRetry(this._dunningAttempts, new Date());
    this._dunningAttempts = decision.attemptNumber;

    if (decision.shouldRetry && decision.nextRetryDate) {
      this._status = SubscriptionStatus.PAST_DUE;
      this._nextBillingAt = decision.nextRetryDate;

      this._domainEvents.push(
        new SubscriptionPastDueDomainEvent(
          this.id,
          this.tenantId,
          this.planCode,
          this._dunningAttempts,
          decision.nextRetryDate,
        ),
      );
    } else {
      this._status = SubscriptionStatus.EXPIRED;

      this._domainEvents.push(
        new SubscriptionUnpaidDomainEvent(
          this.id,
          this.tenantId,
          this.planCode,
          this._dunningAttempts,
        ),
      );
    }
  }

  /**
   * Voluntarily cancels subscription.
   */
  cancel(reason?: string): void {
    if (this._status === SubscriptionStatus.CANCELED) {
      throw new Error('Subscription is already canceled');
    }

    const prev = this._status;
    this._status = SubscriptionStatus.CANCELED;

    this._domainEvents.push(
      new SubscriptionCanceledDomainEvent(
        this.id,
        this.tenantId,
        this.planCode,
        prev,
        reason,
      ),
    );
  }

  /**
   * Factory: creates a brand-new subscription and registers initial event.
   */
  static create(params: {
    tenantId: string;
    merchantAccountCode: string;
    customerReference: string;
    planCode: string;
    amount: Money;
    interval?: BillingInterval;
    storedPaymentMethodToken?: string;
  }): SubscriptionAggregate {
    const cycle = new BillingCycle(params.interval || 'MONTHLY');
    const id = uuidv4();
    const aggregate = new SubscriptionAggregate(
      id,
      params.tenantId,
      params.merchantAccountCode,
      params.customerReference,
      params.planCode,
      params.amount,
      cycle,
      SubscriptionStatus.ACTIVE,
      0,
      undefined,
      params.storedPaymentMethodToken,
    );

    aggregate._domainEvents.push(
      new SubscriptionCreatedDomainEvent(
        aggregate.id,
        aggregate.tenantId,
        aggregate.customerReference,
        aggregate.planCode,
        aggregate.amount,
        aggregate.nextBillingAt,
      ),
    );

    return aggregate;
  }
}
