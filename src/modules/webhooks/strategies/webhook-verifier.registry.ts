import { Injectable } from '@nestjs/common';
import {
  IWebhookVerificationStrategy,
  WebhookVerificationContext,
} from './webhook-verification-strategy.interface';
import { StripeWebhookVerificationStrategy } from './stripe-webhook-verification.strategy';
import { CheckoutWebhookVerificationStrategy } from './checkout-webhook-verification.strategy';
import { TillWebhookVerificationStrategy } from './till-webhook-verification.strategy';
import { StandardHmacWebhookVerificationStrategy } from './standard-hmac-webhook-verification.strategy';

@Injectable()
export class WebhookVerifierRegistry {
  private readonly strategies: IWebhookVerificationStrategy[];
  private readonly fallbackStrategy: StandardHmacWebhookVerificationStrategy;

  constructor(
    stripeStrategy: StripeWebhookVerificationStrategy,
    checkoutStrategy: CheckoutWebhookVerificationStrategy,
    tillStrategy: TillWebhookVerificationStrategy,
    fallbackStrategy: StandardHmacWebhookVerificationStrategy,
  ) {
    this.strategies = [stripeStrategy, checkoutStrategy, tillStrategy];
    this.fallbackStrategy = fallbackStrategy;
  }

  getStrategy(gatewayCode: string): IWebhookVerificationStrategy {
    const matched = this.strategies.find((s) => s.supports(gatewayCode));
    return matched || this.fallbackStrategy;
  }

  verify(context: WebhookVerificationContext): boolean {
    const strategy = this.getStrategy(context.gatewayCode);
    return strategy.verify(context);
  }
}
