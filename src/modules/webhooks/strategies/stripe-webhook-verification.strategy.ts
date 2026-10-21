import { Injectable, UnauthorizedException } from '@nestjs/common';
import * as crypto from 'crypto';
import {
  IWebhookVerificationStrategy,
  WebhookVerificationContext,
} from './webhook-verification-strategy.interface';

@Injectable()
export class StripeWebhookVerificationStrategy implements IWebhookVerificationStrategy {
  readonly gatewayCode = 'STRIPE';

  supports(gatewayCode: string): boolean {
    return gatewayCode.toUpperCase() === 'STRIPE';
  }

  verify(context: WebhookVerificationContext): boolean {
    const sigHeader = (context.headers['stripe-signature'] as string) || '';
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

    // Replay attack protection: reject if older than 5 minutes (300 seconds)
    const nowSec = Math.floor(Date.now() / 1000);
    if (Math.abs(nowSec - Number(timestamp)) > 300) {
      throw new UnauthorizedException(
        'Stripe webhook signature timestamp drift exceeded (replay attack protection)',
      );
    }

    const rawPayloadStr =
      typeof context.rawPayload === 'string'
        ? context.rawPayload
        : context.rawPayload.toString('utf8');

    const signedPayload = `${timestamp}.${rawPayloadStr}`;
    const computed = crypto
      .createHmac('sha256', context.secret)
      .update(Buffer.from(signedPayload))
      .digest('hex');

    const signatureBuffer = Buffer.from(v1Sig);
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
}
