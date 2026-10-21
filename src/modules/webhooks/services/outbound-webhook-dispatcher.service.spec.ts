import { OutboundWebhookDispatcherService } from './outbound-webhook-dispatcher.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  WebhookDeliveredDomainEvent,
  WebhookRetryScheduledDomainEvent,
  WebhookDeadLetteredDomainEvent,
} from '../domain/events/webhook-domain-events';

describe('OutboundWebhookDispatcherService', () => {
  let service: OutboundWebhookDispatcherService;
  let eventEmitter: EventEmitter2;

  beforeEach(() => {
    eventEmitter = new EventEmitter2();
    jest.spyOn(eventEmitter, 'emit');
    service = new OutboundWebhookDispatcherService(eventEmitter);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('generateSignatureHeader', () => {
    it('should generate signature formatted as t={timestamp},v1={hex}', () => {
      const res = service.generateSignatureHeader('{"test":true}', 'secret_123', 1700000000);
      expect(res.headerValue).toContain('t=1700000000,v1=');
      expect(res.signature).toBeDefined();
      expect(res.signature.length).toBe(64); // SHA-256 hex length
    });
  });

  describe('dispatch', () => {
    it('should dispatch outbound webhook and record DELIVERED on 200 OK', async () => {
      // Mock global fetch returning 200 OK
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: jest.fn().mockResolvedValue('{"success":true}'),
      } as any);

      const result = await service.dispatch({
        eventType: 'payment.captured',
        targetUrl: 'https://merchant.example.com/webhooks',
        payload: { transactionReference: 'TX-100', amount: 50.0 },
      });

      expect(result.status).toBe('DELIVERED');
      expect(result.statusCode).toBe(200);
      expect(result.retryCount).toBe(0);
      expect(result.signature).toBeDefined();

      expect(eventEmitter.emit).toHaveBeenCalledWith(
        WebhookDeliveredDomainEvent.EVENT_NAME,
        expect.any(WebhookDeliveredDomainEvent),
      );
    });

    it('should schedule retry and record RETRYING on HTTP 500 error', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 500,
        text: jest.fn().mockResolvedValue('Internal Server Error'),
      } as any);

      const result = await service.dispatch({
        eventType: 'payment.declined',
        targetUrl: 'https://merchant.example.com/webhooks',
        payload: { transactionReference: 'TX-500', error: 'DECLINED' },
      });

      expect(result.status).toBe('RETRYING');
      expect(result.statusCode).toBe(500);
      expect(result.retryCount).toBe(1);
      expect(result.nextRetryAt).toBeDefined();

      expect(eventEmitter.emit).toHaveBeenCalledWith(
        WebhookRetryScheduledDomainEvent.EVENT_NAME,
        expect.any(WebhookRetryScheduledDomainEvent),
      );
    });

    it('should schedule retry on network connection exception', async () => {
      global.fetch = jest.fn().mockRejectedValue(new Error('ECONNREFUSED'));

      const result = await service.dispatch({
        eventType: 'dispute.opened',
        targetUrl: 'https://unreachable.example.com/webhooks',
        payload: { disputeReference: 'DISP-01' },
      });

      expect(result.status).toBe('RETRYING');
      expect(result.retryCount).toBe(1);
      expect(result.nextRetryAt).toBeDefined();
    });
  });

  describe('retryDelivery & Dead-Letter Queue', () => {
    it('should transition to DEAD_LETTER after max retries exceeded', async () => {
      global.fetch = jest.fn().mockRejectedValue(new Error('Gateway Timeout'));

      // Dispatch with maxRetries: 2
      const initResult = await service.dispatch({
        eventType: 'payment.captured',
        targetUrl: 'https://failing.example.com/webhooks',
        payload: { ref: 'TX-DLQ' },
        maxRetries: 2,
      });

      expect(initResult.status).toBe('RETRYING');
      expect(initResult.retryCount).toBe(1);

      // Retry 1 -> count = 2
      const retry1 = await service.retryDelivery(initResult.eventId);
      expect(retry1?.status).toBe('RETRYING');
      expect(retry1?.retryCount).toBe(2);

      // Retry 2 -> count = 3 > maxRetries (2) -> DEAD_LETTER
      const retry2 = await service.retryDelivery(initResult.eventId);
      expect(retry2?.status).toBe('DEAD_LETTER');
      expect(retry2?.retryCount).toBe(3);

      expect(eventEmitter.emit).toHaveBeenCalledWith(
        WebhookDeadLetteredDomainEvent.EVENT_NAME,
        expect.any(WebhookDeadLetteredDomainEvent),
      );
    });
  });
});
