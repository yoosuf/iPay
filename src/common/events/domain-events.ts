export class PaymentCapturedEvent {
  static readonly EVENT_NAME = 'payment.captured';

  constructor(
    public readonly tenantId: string,
    public readonly merchantAccountId: string,
    public readonly transactionReference: string,
    public readonly amount: number,
    public readonly currency: string,
    public readonly gatewayCode: string,
    public readonly gatewayTransactionId: string,
    public readonly channel: string,
    public readonly customerEmail?: string,
    public readonly metadata?: Record<string, unknown>,
    public readonly timestamp: Date = new Date(),
  ) {}
}

export class PaymentDeclinedEvent {
  static readonly EVENT_NAME = 'payment.declined';

  constructor(
    public readonly tenantId: string,
    public readonly merchantAccountId: string,
    public readonly transactionReference: string,
    public readonly amount: number,
    public readonly currency: string,
    public readonly initialGateway: string,
    public readonly attemptsCount: number,
    public readonly errorCode?: string,
    public readonly errorMessage?: string,
    public readonly timestamp: Date = new Date(),
  ) {}
}

export class PaymentRefundedEvent {
  static readonly EVENT_NAME = 'payment.refunded';

  constructor(
    public readonly tenantId: string,
    public readonly merchantAccountId: string,
    public readonly transactionReference: string,
    public readonly refundReference: string,
    public readonly amount: number,
    public readonly currency: string,
    public readonly gatewayRefundId: string,
    public readonly timestamp: Date = new Date(),
  ) {}
}

export class DisputeOpenedEvent {
  static readonly EVENT_NAME = 'dispute.opened';

  constructor(
    public readonly tenantId: string,
    public readonly merchantAccountId: string,
    public readonly transactionReference: string,
    public readonly disputeReference: string,
    public readonly amount: number,
    public readonly currency: string,
    public readonly reason: string,
    public readonly source: 'ETHOCA_ALERT' | 'VERIFI_CDR' | 'GATEWAY_CHARGEBACK',
    public readonly timestamp: Date = new Date(),
  ) {}
}

export class SubscriptionBilledEvent {
  static readonly EVENT_NAME = 'subscription.billed';

  constructor(
    public readonly tenantId: string,
    public readonly subscriptionId: string,
    public readonly planCode: string,
    public readonly amount: number,
    public readonly currency: string,
    public readonly status: 'SUCCESS' | 'FAILED',
    public readonly timestamp: Date = new Date(),
  ) {}
}
