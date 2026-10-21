import { WebhookDeliveryAggregate } from './webhook-delivery.aggregate';
import {
  WebhookDeliveredDomainEvent,
  WebhookRetryScheduledDomainEvent,
  WebhookDeadLetteredDomainEvent,
} from '../events/webhook-domain-events';

describe('WebhookDeliveryAggregate (DDD Outbound Delivery)', () => {
  it('should initialize delivery in PENDING status', () => {
    const delivery = WebhookDeliveryAggregate.create({
      tenantId: 'tenant-1',
      eventType: 'payment.captured',
      targetUrl: 'https://api.merchant.com/webhook',
      payload: { transactionReference: 'TX-123' },
    });

    expect(delivery.status).toBe('PENDING');
    expect(delivery.retryCount).toBe(0);
    expect(delivery.eventId).toBeDefined();
  });

  it('should record delivery success', () => {
    const delivery = WebhookDeliveryAggregate.create({
      tenantId: 'tenant-1',
      eventType: 'payment.captured',
      targetUrl: 'https://api.merchant.com/webhook',
      payload: { transactionReference: 'TX-123' },
    });

    delivery.recordDeliverySuccess(200, '{"ok":true}');
    expect(delivery.status).toBe('DELIVERED');
    expect(delivery.responseStatusCode).toBe(200);
    expect(delivery.domainEvents.some((e) => e instanceof WebhookDeliveredDomainEvent)).toBe(true);
  });

  it('should calculate exponential backoff retries and transition to DEAD_LETTER when retries exhausted', () => {
    const delivery = WebhookDeliveryAggregate.create({
      tenantId: 'tenant-1',
      eventType: 'payment.captured',
      targetUrl: 'https://api.merchant.com/webhook',
      payload: { transactionReference: 'TX-123' },
      maxRetries: 2,
    });

    // Attempt 1: retry 1 -> RETRYING (+60s)
    delivery.recordDeliveryFailure('Connection timeout', 504);
    expect(delivery.status).toBe('RETRYING');
    expect(delivery.retryCount).toBe(1);
    expect(delivery.nextRetryAt).toBeDefined();
    expect(delivery.domainEvents.some((e) => e instanceof WebhookRetryScheduledDomainEvent)).toBe(true);

    // Attempt 2: retry 2 -> RETRYING (+120s)
    delivery.recordDeliveryFailure('502 Bad Gateway', 502);
    expect(delivery.status).toBe('RETRYING');
    expect(delivery.retryCount).toBe(2);

    // Attempt 3: retry 3 > maxRetries (2) -> DEAD_LETTER
    delivery.recordDeliveryFailure('500 Internal Server Error', 500);
    expect(delivery.status).toBe('DEAD_LETTER');
    expect(delivery.domainEvents.some((e) => e instanceof WebhookDeadLetteredDomainEvent)).toBe(true);
  });
});
