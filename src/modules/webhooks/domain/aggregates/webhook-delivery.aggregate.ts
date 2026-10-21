import { v4 as uuidv4 } from 'uuid';
import {
  WebhookDeliveredDomainEvent,
  WebhookRetryScheduledDomainEvent,
  WebhookDeadLetteredDomainEvent,
} from '../events/webhook-domain-events';

export type WebhookDeliveryStatus = 'PENDING' | 'DELIVERED' | 'RETRYING' | 'DEAD_LETTER';

export class WebhookDeliveryAggregate {
  private _status: WebhookDeliveryStatus;
  private _retryCount: number;
  private _nextRetryAt?: Date;
  private _responseStatusCode?: number;
  private _responseBody?: string;
  private readonly _domainEvents: unknown[] = [];

  constructor(
    public readonly id: string,
    public readonly tenantId: string,
    public readonly eventId: string,
    public readonly eventType: string,
    public readonly targetUrl: string,
    public readonly payload: Record<string, unknown>,
    public readonly maxRetries = 5,
    status: WebhookDeliveryStatus = 'PENDING',
    retryCount = 0,
    nextRetryAt?: Date,
    responseStatusCode?: number,
    responseBody?: string,
    public readonly createdAt: Date = new Date(),
  ) {
    if (!targetUrl || !targetUrl.startsWith('http')) {
      throw new Error(`Invalid webhook targetUrl: ${targetUrl}`);
    }
    this._status = status;
    this._retryCount = retryCount;
    this._nextRetryAt = nextRetryAt;
    this._responseStatusCode = responseStatusCode;
    this._responseBody = responseBody;
  }

  get status(): WebhookDeliveryStatus {
    return this._status;
  }

  get retryCount(): number {
    return this._retryCount;
  }

  get nextRetryAt(): Date | undefined {
    return this._nextRetryAt;
  }

  get responseStatusCode(): number | undefined {
    return this._responseStatusCode;
  }

  get responseBody(): string | undefined {
    return this._responseBody;
  }

  get domainEvents(): ReadonlyArray<unknown> {
    return Object.freeze([...this._domainEvents]);
  }

  clearDomainEvents(): void {
    this._domainEvents.length = 0;
  }

  /**
   * Records successful HTTP delivery (HTTP 2xx).
   */
  recordDeliverySuccess(statusCode: number, responseBody: string): void {
    this._status = 'DELIVERED';
    this._responseStatusCode = statusCode;
    this._responseBody = responseBody;
    this._nextRetryAt = undefined;

    this._domainEvents.push(
      new WebhookDeliveredDomainEvent(
        this.eventId,
        this.eventType,
        this.targetUrl,
        statusCode,
      ),
    );
  }

  /**
   * Records a failed delivery attempt.
   * Calculates exponential backoff: delay = 60 * 2^(retryCount) seconds.
   * If retryCount exceeds maxRetries, transitions to DEAD_LETTER queue.
   */
  recordDeliveryFailure(errorMsg: string, statusCode?: number): void {
    this._retryCount++;
    this._responseStatusCode = statusCode;
    this._responseBody = errorMsg;

    if (this._retryCount > this.maxRetries) {
      this._status = 'DEAD_LETTER';
      this._nextRetryAt = undefined;

      this._domainEvents.push(
        new WebhookDeadLetteredDomainEvent(
          this.eventId,
          this.eventType,
          this.targetUrl,
          this._retryCount,
          errorMsg,
        ),
      );
    } else {
      this._status = 'RETRYING';
      // Exponential backoff: 1m, 2m, 4m, 8m, 16m
      const delaySeconds = 60 * Math.pow(2, this._retryCount - 1);
      this._nextRetryAt = new Date(Date.now() + delaySeconds * 1000);

      this._domainEvents.push(
        new WebhookRetryScheduledDomainEvent(
          this.eventId,
          this.eventType,
          this.targetUrl,
          this._retryCount,
          this._nextRetryAt,
          errorMsg,
        ),
      );
    }
  }

  static create(params: {
    tenantId: string;
    eventType: string;
    targetUrl: string;
    payload: Record<string, unknown>;
    maxRetries?: number;
  }): WebhookDeliveryAggregate {
    const id = uuidv4();
    const eventId = `EVT-${Date.now()}-${uuidv4().slice(0, 8)}`;

    return new WebhookDeliveryAggregate(
      id,
      params.tenantId,
      eventId,
      params.eventType,
      params.targetUrl,
      params.payload,
      params.maxRetries ?? 5,
    );
  }
}
