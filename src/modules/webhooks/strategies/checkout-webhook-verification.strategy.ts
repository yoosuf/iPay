import { Injectable, UnauthorizedException } from '@nestjs/common';
import * as crypto from 'crypto';
import {
  IWebhookVerificationStrategy,
  WebhookVerificationContext,
} from './webhook-verification-strategy.interface';

@Injectable()
export class CheckoutWebhookVerificationStrategy implements IWebhookVerificationStrategy {
  readonly gatewayCode = 'CHECKOUT';

  supports(gatewayCode: string): boolean {
    return gatewayCode.toUpperCase() === 'CHECKOUT';
  }

  verify(context: WebhookVerificationContext): boolean {
    const signature =
      (context.headers['cko-signature'] as string) ||
      (context.headers['x-webhook-signature'] as string) ||
      (context.headers['signature'] as string);

    if (!signature) {
      throw new UnauthorizedException('Missing cko-signature header');
    }

    const payload =
      typeof context.rawPayload === 'string'
        ? Buffer.from(context.rawPayload)
        : context.rawPayload;

    const computed = crypto
      .createHmac('sha256', context.secret)
      .update(payload)
      .digest('hex');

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
}
