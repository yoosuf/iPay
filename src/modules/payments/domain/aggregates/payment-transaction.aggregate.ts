import {
  PaymentStatus,
  PaymentChannel,
  GatewayCode,
  NormalizedErrorCode,
} from '../../../gateways/interfaces/payment-gateway-adapter.interface';
import { Money } from '../value-objects/money.value-object';
import { TransactionReference } from '../value-objects/transaction-reference.value-object';
import { CardSummaryVO } from '../value-objects/card-summary.value-object';
import {
  assertValidTransition,
} from '../transaction-state-machine';
import {
  IDomainEvent,
  TransactionInitiatedDomainEvent,
  TransactionCapturedDomainEvent,
  TransactionDeclinedDomainEvent,
  TransactionCascadedDomainEvent,
  TransactionRefundedDomainEvent,
  TransactionVoidedDomainEvent,
} from '../events/payment-domain-events';

export interface CascadeAttemptRecord {
  readonly attemptNumber: number;
  readonly gatewayCode: GatewayCode;
  readonly status: PaymentStatus | 'ERROR';
  readonly rawResponseCode?: string;
  readonly normalizedErrorCode?: NormalizedErrorCode | string;
  readonly latencyMs: number;
}

export interface PaymentTransactionProps {
  id: string;
  tenantId: string;
  merchantAccountId: string;
  reference: TransactionReference;
  money: Money;
  channel: PaymentChannel;
  status: PaymentStatus;
  gatewayCode: GatewayCode;
  idempotencyKey?: string;
  gatewayTransactionId?: string;
  authorizationCode?: string;
  cardSummary?: CardSummaryVO;
  errorCode?: string;
  errorMessage?: string;
  customerEmail?: string;
  customerReference?: string;
  metadata: Record<string, unknown>;
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * PaymentTransaction Aggregate Root (Domain-Driven Design).
 * Maintains all transaction invariants, encapsulates lifecycle transitions,
 * records cascade attempts, and collects domain events for dispatch.
 */
export class PaymentTransactionAggregate {
  private readonly _id: string;
  private readonly _tenantId: string;
  private readonly _merchantAccountId: string;
  private readonly _reference: TransactionReference;
  private readonly _money: Money;
  private readonly _channel: PaymentChannel;
  private _status: PaymentStatus;
  private _gatewayCode: GatewayCode;
  private _idempotencyKey?: string;
  private _gatewayTransactionId?: string;
  private _authorizationCode?: string;
  private _cardSummary?: CardSummaryVO;
  private _errorCode?: string;
  private _errorMessage?: string;
  private _customerEmail?: string;
  private _customerReference?: string;
  private _metadata: Record<string, unknown>;
  private readonly _cascadeAttempts: CascadeAttemptRecord[] = [];
  private readonly _domainEvents: IDomainEvent[] = [];
  private readonly _createdAt: Date;
  private _updatedAt: Date;

  constructor(props: PaymentTransactionProps) {
    this._id = props.id;
    this._tenantId = props.tenantId;
    this._merchantAccountId = props.merchantAccountId;
    this._reference = props.reference;
    this._money = props.money;
    this._channel = props.channel;
    this._status = props.status;
    this._gatewayCode = props.gatewayCode;
    this._idempotencyKey = props.idempotencyKey;
    this._gatewayTransactionId = props.gatewayTransactionId;
    this._authorizationCode = props.authorizationCode;
    this._cardSummary = props.cardSummary;
    this._errorCode = props.errorCode;
    this._errorMessage = props.errorMessage;
    this._customerEmail = props.customerEmail;
    this._customerReference = props.customerReference;
    this._metadata = { ...props.metadata };
    this._createdAt = props.createdAt || new Date();
    this._updatedAt = props.updatedAt || new Date();
  }

  static createInitiated(props: {
    id: string;
    tenantId: string;
    merchantAccountId: string;
    reference: string;
    amount: number;
    currency: string;
    channel: PaymentChannel;
    initialGateway: GatewayCode;
    idempotencyKey?: string;
    customerEmail?: string;
    customerReference?: string;
    metadata?: Record<string, unknown>;
  }): PaymentTransactionAggregate {
    const aggregate = new PaymentTransactionAggregate({
      id: props.id,
      tenantId: props.tenantId,
      merchantAccountId: props.merchantAccountId,
      reference: new TransactionReference(props.reference),
      money: new Money(props.amount, props.currency),
      channel: props.channel,
      status: 'INITIATED',
      gatewayCode: props.initialGateway,
      idempotencyKey: props.idempotencyKey,
      customerEmail: props.customerEmail,
      customerReference: props.customerReference,
      metadata: props.metadata || {},
    });

    aggregate.recordEvent(
      new TransactionInitiatedDomainEvent(
        props.id,
        props.tenantId,
        props.merchantAccountId,
        props.reference,
        props.amount,
        props.currency,
        props.channel,
      ),
    );

    return aggregate;
  }

  // Getters
  get id(): string { return this._id; }
  get tenantId(): string { return this._tenantId; }
  get merchantAccountId(): string { return this._merchantAccountId; }
  get reference(): TransactionReference { return this._reference; }
  get money(): Money { return this._money; }
  get channel(): PaymentChannel { return this._channel; }
  get status(): PaymentStatus { return this._status; }
  get gatewayCode(): GatewayCode { return this._gatewayCode; }
  get idempotencyKey(): string | undefined { return this._idempotencyKey; }
  get gatewayTransactionId(): string | undefined { return this._gatewayTransactionId; }
  get authorizationCode(): string | undefined { return this._authorizationCode; }
  get cardSummary(): CardSummaryVO | undefined { return this._cardSummary; }
  get errorCode(): string | undefined { return this._errorCode; }
  get errorMessage(): string | undefined { return this._errorMessage; }
  get customerEmail(): string | undefined { return this._customerEmail; }
  get customerReference(): string | undefined { return this._customerReference; }
  get metadata(): Readonly<Record<string, unknown>> { return this._metadata; }
  get cascadeAttempts(): ReadonlyArray<CascadeAttemptRecord> { return this._cascadeAttempts; }
  get createdAt(): Date { return this._createdAt; }
  get updatedAt(): Date { return this._updatedAt; }

  // State Transition Methods
  markPending(): void {
    assertValidTransition(this._status, 'PENDING');
    this._status = 'PENDING';
    this._updatedAt = new Date();
  }

  capture(params: {
    gatewayCode: GatewayCode;
    gatewayTransactionId: string;
    authorizationCode?: string;
    cardSummary?: CardSummaryVO;
    metadata?: Record<string, unknown>;
  }): void {
    assertValidTransition(this._status, 'CAPTURED');
    this._status = 'CAPTURED';
    this._gatewayCode = params.gatewayCode;
    this._gatewayTransactionId = params.gatewayTransactionId;
    this._authorizationCode = params.authorizationCode;
    if (params.cardSummary) this._cardSummary = params.cardSummary;
    if (params.metadata) this._metadata = { ...this._metadata, ...params.metadata };
    this._updatedAt = new Date();

    this.recordEvent(
      new TransactionCapturedDomainEvent(
        this._id,
        this._tenantId,
        this._merchantAccountId,
        this._reference.value,
        this._money.amount,
        this._money.currency,
        params.gatewayCode,
        params.gatewayTransactionId,
        params.authorizationCode,
      ),
    );
  }

  decline(params: {
    gatewayCode: GatewayCode;
    errorCode: string;
    errorMessage: string;
    isCascadable: boolean;
  }): void {
    assertValidTransition(this._status, 'DECLINED');
    this._status = 'DECLINED';
    this._gatewayCode = params.gatewayCode;
    this._errorCode = params.errorCode;
    this._errorMessage = params.errorMessage;
    this._updatedAt = new Date();

    this.recordEvent(
      new TransactionDeclinedDomainEvent(
        this._id,
        this._tenantId,
        this._merchantAccountId,
        this._reference.value,
        params.gatewayCode,
        params.errorCode,
        params.errorMessage,
        params.isCascadable,
      ),
    );
  }

  fail(errorMessage: string): void {
    assertValidTransition(this._status, 'FAILED');
    this._status = 'FAILED';
    this._errorMessage = errorMessage;
    this._updatedAt = new Date();
  }

  refund(params: {
    refundReference: string;
    refundAmount: number;
    totalRefundedSoFar: number;
    gatewayRefundId?: string;
  }): { newStatus: PaymentStatus; remainingBalance: number } {
    if (params.refundAmount <= 0) {
      throw new Error(`Refund amount must be greater than zero: ${params.refundAmount}`);
    }

    const newTotalRefunded = params.totalRefundedSoFar + params.refundAmount;
    if (newTotalRefunded > this._money.amount) {
      throw new Error(
        `Over-refund prevented: cannot refund ${params.refundAmount} ${this._money.currency}. Max capturable remaining: ${this._money.amount - params.totalRefundedSoFar}`,
      );
    }

    const isFullRefund = Math.abs(newTotalRefunded - this._money.amount) < 0.001;
    const nextStatus: PaymentStatus = isFullRefund ? 'REFUNDED' : 'PARTIALLY_REFUNDED';

    assertValidTransition(this._status, nextStatus);
    this._status = nextStatus;
    this._updatedAt = new Date();

    const remainingBalance = Math.max(0, Math.round((this._money.amount - newTotalRefunded) * 100) / 100);

    this.recordEvent(
      new TransactionRefundedDomainEvent(
        this._id,
        this._tenantId,
        this._merchantAccountId,
        this._reference.value,
        params.refundReference,
        params.refundAmount,
        this._money.currency,
        nextStatus,
        remainingBalance,
        params.gatewayRefundId,
      ),
    );

    return { newStatus: nextStatus, remainingBalance };
  }

  void(reason?: string): void {
    assertValidTransition(this._status, 'VOIDED');
    this._status = 'VOIDED';
    this._updatedAt = new Date();

    this.recordEvent(
      new TransactionVoidedDomainEvent(
        this._id,
        this._tenantId,
        this._merchantAccountId,
        this._reference.value,
        reason,
      ),
    );
  }

  recordCascadeAttempt(attempt: CascadeAttemptRecord): void {
    this._cascadeAttempts.push(attempt);
    if (attempt.attemptNumber > 1) {
      const prev = this._cascadeAttempts[attempt.attemptNumber - 2];
      if (prev) {
        this.recordEvent(
          new TransactionCascadedDomainEvent(
            this._id,
            this._reference.value,
            prev.gatewayCode,
            attempt.gatewayCode,
            attempt.attemptNumber,
            prev.normalizedErrorCode || 'Soft decline',
          ),
        );
      }
    }
  }

  pullDomainEvents(): IDomainEvent[] {
    const events = [...this._domainEvents];
    this._domainEvents.length = 0;
    return events;
  }

  private recordEvent(event: IDomainEvent): void {
    this._domainEvents.push(event);
  }
}
