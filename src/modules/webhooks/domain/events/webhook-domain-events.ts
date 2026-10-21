export class WebhookDeliveredDomainEvent {
  static readonly EVENT_NAME = 'webhook.delivered';
  constructor(
    public readonly eventId: string,
    public readonly eventType: string,
    public readonly targetUrl: string,
    public readonly responseStatusCode: number,
    public readonly occurredAt: Date = new Date(),
  ) {}
}

export class WebhookRetryScheduledDomainEvent {
  static readonly EVENT_NAME = 'webhook.retry_scheduled';
  constructor(
    public readonly eventId: string,
    public readonly eventType: string,
    public readonly targetUrl: string,
    public readonly retryCount: number,
    public readonly nextRetryAt: Date,
    public readonly lastError: string,
    public readonly occurredAt: Date = new Date(),
  ) {}
}

export class WebhookDeadLetteredDomainEvent {
  static readonly EVENT_NAME = 'webhook.dead_lettered';
  constructor(
    public readonly eventId: string,
    public readonly eventType: string,
    public readonly targetUrl: string,
    public readonly totalRetries: number,
    public readonly finalError: string,
    public readonly occurredAt: Date = new Date(),
  ) {}
}
