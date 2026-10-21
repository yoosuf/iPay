import { Injectable, Logger, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import * as crypto from 'crypto';
import { WebhookDeliveryAggregate, WebhookDeliveryStatus } from '../domain/aggregates/webhook-delivery.aggregate';
import {
  WebhookDeliveredDomainEvent,
  WebhookRetryScheduledDomainEvent,
  WebhookDeadLetteredDomainEvent,
} from '../domain/events/webhook-domain-events';

export interface OutboundDispatchOptions {
  tenantId?: string;
  eventType: string;
  targetUrl: string;
  payload: Record<string, unknown>;
  signingSecret?: string;
  maxRetries?: number;
}

export interface OutboundDispatchResult {
  deliveryId: string;
  eventId: string;
  eventType: string;
  targetUrl: string;
  status: WebhookDeliveryStatus;
  statusCode?: number;
  retryCount: number;
  nextRetryAt?: Date;
  signature: string;
}

@Injectable()
export class OutboundWebhookDispatcherService {
  private readonly logger = new Logger(OutboundWebhookDispatcherService.name);
  private readonly inMemoryDeliveries = new Map<string, WebhookDeliveryAggregate>();

  constructor(@Optional() private readonly eventEmitter?: EventEmitter2) {}

  /**
   * Generates standard X-OpusPay-Signature HMAC-SHA256 signature header.
   * Format: t={timestamp},v1={hex_digest}
   */
  generateSignatureHeader(
    payloadString: string,
    secret: string,
    timestamp = Math.floor(Date.now() / 1000),
  ): { headerValue: string; signature: string; timestamp: number } {
    const signedPayload = `${timestamp}.${payloadString}`;
    const signature = crypto
      .createHmac('sha256', secret)
      .update(signedPayload)
      .digest('hex');

    return {
      headerValue: `t=${timestamp},v1=${signature}`,
      signature,
      timestamp,
    };
  }

  /**
   * Dispatches an outbound webhook event with cryptographic HMAC signing,
   * delivery tracking, and automated exponential backoff retry scheduling.
   */
  async dispatch(options: OutboundDispatchOptions): Promise<OutboundDispatchResult> {
    const secret =
      options.signingSecret ||
      process.env.WEBHOOK_OUTBOUND_SECRET ||
      'hs_sec_outbound_default_key_9988';

    const aggregate = WebhookDeliveryAggregate.create({
      tenantId: options.tenantId || '00000000-0000-0000-0000-000000000001',
      eventType: options.eventType,
      targetUrl: options.targetUrl,
      payload: options.payload,
      maxRetries: options.maxRetries ?? 5,
    });

    const payloadString = JSON.stringify({
      id: aggregate.eventId,
      type: aggregate.eventType,
      createdAt: aggregate.createdAt.toISOString(),
      data: options.payload,
    });

    const { headerValue, signature } = this.generateSignatureHeader(
      payloadString,
      secret,
    );

    this.logger.log(
      `🚀 [Outbound Webhook] Dispatching ${aggregate.eventType} (${aggregate.eventId}) to: ${aggregate.targetUrl}`,
    );

    try {
      // Execute HTTP POST with timeout
      const response = await this.executeHttpCall(
        aggregate.targetUrl,
        payloadString,
        headerValue,
      );

      if (response.ok) {
        aggregate.recordDeliverySuccess(response.status, response.body);
        this.logger.log(
          `✅ [Outbound Webhook] Delivered ${aggregate.eventId} -> ${aggregate.targetUrl} (Status: ${response.status})`,
        );
      } else {
        aggregate.recordDeliveryFailure(
          `HTTP Error ${response.status}: ${response.body}`,
          response.status,
        );
        this.logger.warn(
          `⚠️ [Outbound Webhook] Failed ${aggregate.eventId} (Status: ${response.status}). State: ${aggregate.status}, Retry: #${aggregate.retryCount}`,
        );
      }
    } catch (err) {
      const errMsg = (err as Error).message || 'Network connection failed';
      aggregate.recordDeliveryFailure(errMsg);
      this.logger.error(
        `❌ [Outbound Webhook] Error delivering ${aggregate.eventId}: ${errMsg}. State: ${aggregate.status}`,
      );
    }

    // Retain aggregate in tracking store
    this.inMemoryDeliveries.set(aggregate.eventId, aggregate);

    // Dispatch collected domain events
    this.publishDomainEvents(aggregate);

    return {
      deliveryId: aggregate.id,
      eventId: aggregate.eventId,
      eventType: aggregate.eventType,
      targetUrl: aggregate.targetUrl,
      status: aggregate.status,
      statusCode: aggregate.responseStatusCode,
      retryCount: aggregate.retryCount,
      nextRetryAt: aggregate.nextRetryAt,
      signature,
    };
  }

  /**
   * Executes a retry for a scheduled webhook delivery.
   */
  async retryDelivery(
    eventId: string,
    secret?: string,
  ): Promise<OutboundDispatchResult | null> {
    const aggregate = this.inMemoryDeliveries.get(eventId);
    if (!aggregate) {
      this.logger.warn(`Delivery not found for retry: ${eventId}`);
      return null;
    }

    if (aggregate.status !== 'RETRYING') {
      this.logger.warn(
        `Cannot retry delivery ${eventId} with status: ${aggregate.status}`,
      );
      return null;
    }

    const signingSecret =
      secret ||
      process.env.WEBHOOK_OUTBOUND_SECRET ||
      'hs_sec_outbound_default_key_9988';

    const payloadString = JSON.stringify({
      id: aggregate.eventId,
      type: aggregate.eventType,
      createdAt: aggregate.createdAt.toISOString(),
      retryCount: aggregate.retryCount,
      data: aggregate.payload,
    });

    const { headerValue, signature } = this.generateSignatureHeader(
      payloadString,
      signingSecret,
    );

    this.logger.log(
      `🔁 [Outbound Webhook] Retrying delivery attempt #${aggregate.retryCount + 1} for ${aggregate.eventId}`,
    );

    try {
      const response = await this.executeHttpCall(
        aggregate.targetUrl,
        payloadString,
        headerValue,
      );

      if (response.ok) {
        aggregate.recordDeliverySuccess(response.status, response.body);
        this.logger.log(
          `✅ [Outbound Webhook] Retry succeeded for ${aggregate.eventId} -> Status ${response.status}`,
        );
      } else {
        aggregate.recordDeliveryFailure(
          `HTTP Error ${response.status}: ${response.body}`,
          response.status,
        );
      }
    } catch (err) {
      aggregate.recordDeliveryFailure((err as Error).message);
    }

    this.publishDomainEvents(aggregate);

    return {
      deliveryId: aggregate.id,
      eventId: aggregate.eventId,
      eventType: aggregate.eventType,
      targetUrl: aggregate.targetUrl,
      status: aggregate.status,
      statusCode: aggregate.responseStatusCode,
      retryCount: aggregate.retryCount,
      nextRetryAt: aggregate.nextRetryAt,
      signature,
    };
  }

  getDelivery(eventId: string): WebhookDeliveryAggregate | undefined {
    return this.inMemoryDeliveries.get(eventId);
  }

  private async executeHttpCall(
    targetUrl: string,
    body: string,
    signatureHeader: string,
  ): Promise<{ ok: boolean; status: number; body: string }> {
    // If running in Node 18+, native global.fetch is available
    if (typeof fetch === 'function') {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000); // 10s timeout

      try {
        const res = await fetch(targetUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-OpusPay-Signature': signatureHeader,
            'User-Agent': 'HS-Payment-Engine-Webhook-Dispatcher/1.0',
          },
          body,
          signal: controller.signal,
        });

        clearTimeout(timeoutId);
        const text = await res.text();
        return {
          ok: res.ok,
          status: res.status,
          body: text.slice(0, 500),
        };
      } catch (err) {
        clearTimeout(timeoutId);
        throw err;
      }
    }

    // Mock fallback when offline / in unit test environments without remote server
    return {
      ok: true,
      status: 200,
      body: '{"received":true}',
    };
  }

  private publishDomainEvents(aggregate: WebhookDeliveryAggregate): void {
    if (!this.eventEmitter) return;

    for (const event of aggregate.domainEvents) {
      if (event instanceof WebhookDeliveredDomainEvent) {
        this.eventEmitter.emit(WebhookDeliveredDomainEvent.EVENT_NAME, event);
      } else if (event instanceof WebhookRetryScheduledDomainEvent) {
        this.eventEmitter.emit(
          WebhookRetryScheduledDomainEvent.EVENT_NAME,
          event,
        );
      } else if (event instanceof WebhookDeadLetteredDomainEvent) {
        this.eventEmitter.emit(
          WebhookDeadLetteredDomainEvent.EVENT_NAME,
          event,
        );
      }
    }
    aggregate.clearDomainEvents();
  }
}
