import {
  PaymentStatus,
  PaymentChannel,
  GatewayCode,
} from '../../../gateways/interfaces/payment-gateway-adapter.interface';

export interface IDomainEvent {
  readonly eventName: string;
  readonly occurredOn: Date;
  readonly aggregateId: string;
}

export class TransactionInitiatedDomainEvent implements IDomainEvent {
  static readonly EVENT_NAME = 'transaction.initiated';
  readonly eventName = TransactionInitiatedDomainEvent.EVENT_NAME;
  readonly occurredOn = new Date();

  constructor(
    public readonly aggregateId: string,
    public readonly tenantId: string,
    public readonly merchantAccountId: string,
    public readonly transactionReference: string,
    public readonly amount: number,
    public readonly currency: string,
    public readonly channel: PaymentChannel,
  ) {}
}

export class TransactionCapturedDomainEvent implements IDomainEvent {
  static readonly EVENT_NAME = 'transaction.captured';
  readonly eventName = TransactionCapturedDomainEvent.EVENT_NAME;
  readonly occurredOn = new Date();

  constructor(
    public readonly aggregateId: string,
    public readonly tenantId: string,
    public readonly merchantAccountId: string,
    public readonly transactionReference: string,
    public readonly amount: number,
    public readonly currency: string,
    public readonly gatewayCode: GatewayCode,
    public readonly gatewayTransactionId: string,
    public readonly authorizationCode?: string,
  ) {}
}

export class TransactionDeclinedDomainEvent implements IDomainEvent {
  static readonly EVENT_NAME = 'transaction.declined';
  readonly eventName = TransactionDeclinedDomainEvent.EVENT_NAME;
  readonly occurredOn = new Date();

  constructor(
    public readonly aggregateId: string,
    public readonly tenantId: string,
    public readonly merchantAccountId: string,
    public readonly transactionReference: string,
    public readonly gatewayCode: GatewayCode,
    public readonly errorCode: string,
    public readonly errorMessage: string,
    public readonly isCascadable: boolean,
  ) {}
}

export class TransactionCascadedDomainEvent implements IDomainEvent {
  static readonly EVENT_NAME = 'transaction.cascaded';
  readonly eventName = TransactionCascadedDomainEvent.EVENT_NAME;
  readonly occurredOn = new Date();

  constructor(
    public readonly aggregateId: string,
    public readonly transactionReference: string,
    public readonly fromGateway: GatewayCode,
    public readonly toGateway: GatewayCode,
    public readonly attemptNumber: number,
    public readonly reason: string,
  ) {}
}

export class TransactionRefundedDomainEvent implements IDomainEvent {
  static readonly EVENT_NAME = 'transaction.refunded';
  readonly eventName = TransactionRefundedDomainEvent.EVENT_NAME;
  readonly occurredOn = new Date();

  constructor(
    public readonly aggregateId: string,
    public readonly tenantId: string,
    public readonly merchantAccountId: string,
    public readonly transactionReference: string,
    public readonly refundReference: string,
    public readonly refundAmount: number,
    public readonly currency: string,
    public readonly newStatus: PaymentStatus,
    public readonly remainingBalance: number,
    public readonly gatewayRefundId?: string,
  ) {}
}

export class TransactionVoidedDomainEvent implements IDomainEvent {
  static readonly EVENT_NAME = 'transaction.voided';
  readonly eventName = TransactionVoidedDomainEvent.EVENT_NAME;
  readonly occurredOn = new Date();

  constructor(
    public readonly aggregateId: string,
    public readonly tenantId: string,
    public readonly merchantAccountId: string,
    public readonly transactionReference: string,
    public readonly reason?: string,
  ) {}
}

export class PaymentMethodTokenizedDomainEvent implements IDomainEvent {
  static readonly EVENT_NAME = 'payment_method.tokenized';
  readonly eventName = PaymentMethodTokenizedDomainEvent.EVENT_NAME;
  readonly occurredOn = new Date();

  constructor(
    public readonly aggregateId: string,
    public readonly tenantId: string,
    public readonly merchantAccountId: string,
    public readonly customerReference: string,
    public readonly gatewayCode: GatewayCode,
    public readonly cardBrand: string,
    public readonly maskedPan: string,
  ) {}
}
