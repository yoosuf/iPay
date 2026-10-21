import {
  Injectable,
  Logger,
  UnauthorizedException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import * as crypto from 'crypto';
import { PaymentTransactionEntity } from '../../database/entities/payment-transaction.entity';
import { RedisService } from '../../common/redis/redis.service';
import { PaymentCapturedEvent, PaymentDeclinedEvent } from '../../common/events/domain-events';
import { PaymentStatus } from '../gateways/interfaces/payment-gateway-adapter.interface';
import { assertValidTransition } from '../payments/domain/transaction-state-machine';
import { WebhookVerifierRegistry } from './strategies/webhook-verifier.registry';
import { WebhookDeliveryAggregate } from './domain/aggregates/webhook-delivery.aggregate';
import { OutboundWebhookDispatcherService } from './services/outbound-webhook-dispatcher.service';

export interface InboundWebhookProcessResult {
  received: boolean;
  gatewayCode: string;
  eventId: string;
  deduplicated?: boolean;
  statusUpdated?: boolean;
  transactionReference?: string;
  newStatus?: string;
}

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);
  private readonly processedEventsMemory = new Set<string>();

  constructor(
    @Optional()
    @InjectRepository(PaymentTransactionEntity)
    private readonly txRepo?: Repository<PaymentTransactionEntity>,
    @Optional() private readonly redis?: RedisService,
    @Optional() private readonly eventEmitter?: EventEmitter2,
    @Optional() private readonly verifierRegistry?: WebhookVerifierRegistry,
    @Optional() private readonly outboundDispatcher?: OutboundWebhookDispatcherService,
  ) {}

  /**
   * Verifies inbound PSP raw body HMAC signature (timing-safe).
   */
  verifyHmacSignature(
    rawBody: Buffer | string,
    signature: string,
    secret: string,
    algorithm = 'sha256',
  ): boolean {
    if (!rawBody || !signature || !secret) {
      throw new UnauthorizedException('Missing payload, signature, or secret for HMAC verification');
    }

    const payload = typeof rawBody === 'string' ? Buffer.from(rawBody) : rawBody;
    const computed = crypto.createHmac(algorithm, secret).update(payload).digest('hex');

    const signatureBuffer = Buffer.from(signature);
    const computedBuffer = Buffer.from(computed);

    if (signatureBuffer.length !== computedBuffer.length) {
      throw new UnauthorizedException('HMAC signature length mismatch');
    }

    const isValid = crypto.timingSafeEqual(signatureBuffer, computedBuffer);
    if (!isValid) {
      throw new UnauthorizedException('Invalid cryptographic HMAC signature');
    }

    return true;
  }

  /**
   * Processes inbound webhook from payment gateways with signature verification, deduplication, and transaction state synchronization.
   */
  async processInboundWebhook(
    gatewayCode: string,
    headers: Record<string, string | string[] | undefined>,
    body: Record<string, any>,
    rawBody?: Buffer | string,
  ): Promise<InboundWebhookProcessResult> {
    const code = gatewayCode.toUpperCase();
    const eventId = String(body.id || body.eventId || body.event_id || `evt_${Date.now()}`);

    // 1. Signature Verification via Strategy Pattern
    const secret =
      process.env[`WEBHOOK_SECRET_${code}`] ||
      process.env.WEBHOOK_SIGNING_SECRET ||
      'test_webhook_secret_key_123';

    if (this.verifierRegistry) {
      this.verifierRegistry.verify({
        gatewayCode: code,
        headers,
        rawPayload: rawBody || JSON.stringify(body),
        secret,
      });
    } else {
      this.verifyProviderSignature(code, headers, rawBody || JSON.stringify(body), secret);
    }

    // 2. Event Deduplication Guard
    const dedupKey = `webhook:dedup:${code}:${eventId}`;
    const isDuplicate = await this.isEventDuplicate(dedupKey);
    if (isDuplicate) {
      this.logger.warn(`🔁 [Webhook Dedup] Event ${eventId} from ${code} already processed. Acknowledging with 200 OK.`);
      return { received: true, gatewayCode: code, eventId, deduplicated: true };
    }

    await this.markEventProcessed(dedupKey);

    // 3. Parse Event & Synchronize Transaction State
    const eventType = String(body.type || body.event || body.eventType || 'payment.succeeded');
    let txRef =
      body.data?.object?.metadata?.transactionReference ||
      body.transactionReference ||
      body.data?.transactionReference;

    if (!txRef && body.data?.object?.id) {
      txRef = body.data.object.id;
    }

    let statusUpdated = false;
    let targetStatus: PaymentStatus | null = null;

    if (
      eventType.includes('succeeded') ||
      eventType.includes('captured') ||
      eventType.includes('charge.complete') ||
      eventType.includes('payment_approved')
    ) {
      targetStatus = 'CAPTURED';
    } else if (
      eventType.includes('failed') ||
      eventType.includes('declined') ||
      eventType.includes('charge.failed')
    ) {
      targetStatus = 'DECLINED';
    }

    if (txRef && targetStatus && this.txRepo) {
      const tx = await this.txRepo.findOne({ where: { transactionReference: txRef } });
      if (tx) {
        try {
          assertValidTransition(tx.status as PaymentStatus, targetStatus);
          tx.status = targetStatus;
          await this.txRepo.save(tx);
          statusUpdated = true;
          this.logger.log(`🔄 [Webhook Sync] Synchronized tx ${txRef} state -> ${targetStatus}`);

          if (this.eventEmitter) {
            if (targetStatus === 'CAPTURED') {
              this.eventEmitter.emit(
                PaymentCapturedEvent.EVENT_NAME,
                new PaymentCapturedEvent(
                  tx.tenantId,
                  'MA_GLOBAL_01',
                  tx.transactionReference,
                  Number(tx.amount),
                  tx.currency,
                  tx.gatewayCode,
                  tx.gatewayTransactionId || `gw_${Date.now()}`,
                  'WEBHOOK_ASYNC',
                ),
              );
            } else if (targetStatus === 'DECLINED') {
              this.eventEmitter.emit(
                PaymentDeclinedEvent.EVENT_NAME,
                new PaymentDeclinedEvent(
                  tx.tenantId,
                  'MA_GLOBAL_01',
                  tx.transactionReference,
                  Number(tx.amount),
                  tx.currency,
                  tx.gatewayCode,
                  1,
                  'WEBHOOK_DECLINED',
                  'Declined via webhook notice',
                ),
              );
            }
          }
        } catch (fsmErr) {
          this.logger.warn(`Ignored state transition for ${txRef}: ${(fsmErr as Error).message}`);
        }
      }
    }

    return {
      received: true,
      gatewayCode: code,
      eventId,
      statusUpdated,
      transactionReference: txRef,
      newStatus: targetStatus || undefined,
    };
  }

  private verifyProviderSignature(
    gatewayCode: string,
    headers: Record<string, string | string[] | undefined>,
    rawPayload: Buffer | string,
    secret: string,
  ): void {
    if (gatewayCode === 'STRIPE') {
      const sigHeader = (headers['stripe-signature'] as string) || '';
      if (!sigHeader) {
        throw new UnauthorizedException('Missing stripe-signature header');
      }

      const parts = sigHeader.split(',').reduce((acc, part) => {
        const [k, v] = part.split('=');
        if (k && v) acc[k.trim()] = v.trim();
        return acc;
      }, {} as Record<string, string>);

      const timestamp = parts['t'];
      const v1Sig = parts['v1'];

      if (!timestamp || !v1Sig) {
        throw new UnauthorizedException('Malformed stripe-signature header');
      }

      const nowSec = Math.floor(Date.now() / 1000);
      if (Math.abs(nowSec - Number(timestamp)) > 300) {
        throw new UnauthorizedException('Stripe webhook signature timestamp drift exceeded (replay attack protection)');
      }

      const signedPayload = `${timestamp}.${typeof rawPayload === 'string' ? rawPayload : rawPayload.toString('utf8')}`;
      this.verifyHmacSignature(signedPayload, v1Sig, secret, 'sha256');
      return;
    }

    const customSig =
      (headers['x-webhook-signature'] as string) ||
      (headers['x-till-signature'] as string) ||
      (headers['cko-signature'] as string) ||
      (headers['signature'] as string);

    if (customSig) {
      this.verifyHmacSignature(rawPayload, customSig, secret, 'sha256');
    }
  }

  private async isEventDuplicate(dedupKey: string): Promise<boolean> {
    if (this.redis) {
      try {
        const client = this.redis.getClient();
        if (client) {
          const exists = await client.get(dedupKey);
          return Boolean(exists);
        }
      } catch (err) {
        this.logger.warn(`Redis dedup check error: ${(err as Error).message}`);
      }
    }
    return this.processedEventsMemory.has(dedupKey);
  }

  private async markEventProcessed(dedupKey: string): Promise<void> {
    if (this.redis) {
      try {
        const client = this.redis.getClient();
        if (client) {
          await client.set(dedupKey, '1', 'EX', 86400); // 24h retention
          return;
        }
      } catch (err) {
        this.logger.warn(`Redis dedup set error: ${(err as Error).message}`);
      }
    }
    this.processedEventsMemory.add(dedupKey);
  }

  /**
   * Dispatches outbound webhook event using WebhookDeliveryAggregate with retry tracking.
   */
  async dispatchOutboundEvent(
    eventType: string,
    payload: Record<string, unknown>,
    endpointUrl?: string,
  ): Promise<{ eventId: string; status: 'QUEUED' | 'SENT' }> {
    const targetUrl = endpointUrl || 'https://webhook.site/default-endpoint';

    if (this.outboundDispatcher) {
      const res = await this.outboundDispatcher.dispatch({
        eventType,
        targetUrl,
        payload,
      });
      return { eventId: res.eventId, status: res.status === 'DELIVERED' ? 'SENT' : 'QUEUED' };
    }

    const delivery = WebhookDeliveryAggregate.create({
      tenantId: '00000000-0000-0000-0000-000000000001',
      eventType,
      targetUrl,
      payload,
    });

    this.logger.log(
      `🚀 [Outbound Webhook] Queued ${eventType} (${delivery.eventId}) to: ${targetUrl}`,
    );

    return { eventId: delivery.eventId, status: 'QUEUED' };
  }
}
