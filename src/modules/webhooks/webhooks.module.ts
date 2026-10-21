import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WebhooksService } from './webhooks.service';
import { WebhookDispatchListener } from './listeners/webhook-dispatch.listener';
import { WebhooksController } from './controllers/webhooks.controller';
import { PaymentTransactionEntity } from '../../database/entities/payment-transaction.entity';
import { StripeWebhookVerificationStrategy } from './strategies/stripe-webhook-verification.strategy';
import { CheckoutWebhookVerificationStrategy } from './strategies/checkout-webhook-verification.strategy';
import { TillWebhookVerificationStrategy } from './strategies/till-webhook-verification.strategy';
import { StandardHmacWebhookVerificationStrategy } from './strategies/standard-hmac-webhook-verification.strategy';
import { WebhookVerifierRegistry } from './strategies/webhook-verifier.registry';
import { OutboundWebhookDispatcherService } from './services/outbound-webhook-dispatcher.service';

@Module({
  imports: [TypeOrmModule.forFeature([PaymentTransactionEntity])],
  controllers: [WebhooksController],
  providers: [
    WebhooksService,
    OutboundWebhookDispatcherService,
    WebhookDispatchListener,
    StripeWebhookVerificationStrategy,
    CheckoutWebhookVerificationStrategy,
    TillWebhookVerificationStrategy,
    StandardHmacWebhookVerificationStrategy,
    WebhookVerifierRegistry,
  ],
  exports: [WebhooksService, OutboundWebhookDispatcherService, WebhookVerifierRegistry],
})
export class WebhooksModule {}
