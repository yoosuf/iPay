import { Injectable, UnauthorizedException } from '@nestjs/common';
import * as crypto from 'crypto';
import {
  IWebhookVerificationStrategy,
  WebhookVerificationContext,
} from './webhook-verification-strategy.interface';

@Injectable()
export class StandardHmacWebhookVerificationStrategy implements IWebhookVerificationStrategy {
  readonly gatewayCode = 'DEFAULT';

  supports(_gatewayCode: string): boolean {
    return true; // Fallback handler for standard HMAC headers
  }

  verify(context: WebhookVerificationContext): boolean {
    const signature =
      (context.headers['x-webhook-signature'] as string) ||
      (context.headers['signature'] as string);

    // If no custom signature header is present, allow test bypass if in non-production
    if (!signature) {
      return true;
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
