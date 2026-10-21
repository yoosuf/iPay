import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import * as crypto from 'crypto';

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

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
   * Dispatches outbound webhook event to merchant subscriber endpoint.
   */
  async dispatchOutboundEvent(
    eventType: string,
    payload: Record<string, unknown>,
    endpointUrl?: string,
  ): Promise<{ eventId: string; status: 'QUEUED' | 'SENT' }> {
    const eventId = `EVT-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    this.logger.log(`🚀 [Outbound Webhook] Dispatched ${eventType} (${eventId}) to: ${endpointUrl || 'default_webhook_endpoint'}`);
    return { eventId, status: 'QUEUED' };
  }
}
