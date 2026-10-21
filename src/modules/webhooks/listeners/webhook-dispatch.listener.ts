import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  PaymentCapturedEvent,
  PaymentDeclinedEvent,
  DisputeOpenedEvent,
} from '../../../common/events/domain-events';
import { WebhooksService } from '../webhooks.service';

@Injectable()
export class WebhookDispatchListener {
  private readonly logger = new Logger(WebhookDispatchListener.name);

  constructor(private readonly webhooksService: WebhooksService) {}

  @OnEvent(PaymentCapturedEvent.EVENT_NAME, { async: true })
  async handlePaymentCaptured(event: PaymentCapturedEvent) {
    this.logger.log(`🔔 [Webhook Listener] Queuing outbound webhook: ${PaymentCapturedEvent.EVENT_NAME}`);
    await this.webhooksService.dispatchOutboundEvent(PaymentCapturedEvent.EVENT_NAME, {
      transactionReference: event.transactionReference,
      amount: event.amount,
      currency: event.currency,
      status: 'CAPTURED',
      gatewayCode: event.gatewayCode,
      timestamp: event.timestamp,
    });
  }

  @OnEvent(PaymentDeclinedEvent.EVENT_NAME, { async: true })
  async handlePaymentDeclined(event: PaymentDeclinedEvent) {
    this.logger.log(`🔔 [Webhook Listener] Queuing outbound webhook: ${PaymentDeclinedEvent.EVENT_NAME}`);
    await this.webhooksService.dispatchOutboundEvent(PaymentDeclinedEvent.EVENT_NAME, {
      transactionReference: event.transactionReference,
      amount: event.amount,
      currency: event.currency,
      status: 'DECLINED',
      errorCode: event.errorCode,
      timestamp: event.timestamp,
    });
  }

  @OnEvent(DisputeOpenedEvent.EVENT_NAME, { async: true })
  async handleDisputeOpened(event: DisputeOpenedEvent) {
    this.logger.log(`🔔 [Webhook Listener] Queuing outbound webhook: ${DisputeOpenedEvent.EVENT_NAME}`);
    await this.webhooksService.dispatchOutboundEvent(DisputeOpenedEvent.EVENT_NAME, {
      disputeReference: event.disputeReference,
      transactionReference: event.transactionReference,
      amount: event.amount,
      currency: event.currency,
      reason: event.reason,
      source: event.source,
      timestamp: event.timestamp,
    });
  }
}
