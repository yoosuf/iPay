import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PaymentCapturedEvent } from '../../../common/events/domain-events';
import { LedgerService } from '../ledger.service';

@Injectable()
export class PaymentLedgerListener {
  private readonly logger = new Logger(PaymentLedgerListener.name);

  constructor(private readonly ledgerService: LedgerService) {}

  @OnEvent(PaymentCapturedEvent.EVENT_NAME, { async: true })
  async handlePaymentCaptured(event: PaymentCapturedEvent) {
    this.logger.log(
      `📥 [Ledger Event Received] Processing capture split for ref=${event.transactionReference}, amount=${event.amount} ${event.currency}`,
    );

    try {
      const merchantAccountCode =
        (event.metadata?.merchantAccountCode as string) || 'MA_DEFAULT_MERCHANT';

      await this.ledgerService.recordPaymentCaptureSplit({
        tenantId: event.tenantId,
        transactionReference: event.transactionReference,
        totalAmount: event.amount,
        currency: event.currency,
        merchantAccountCode,
        commissionRatePct: (event.metadata?.commissionRatePct as number) ?? 20.0,
      });
    } catch (err) {
      this.logger.error(
        `Failed to record ledger split for ref=${event.transactionReference}: ${(err as Error).message}`,
        (err as Error).stack,
      );
    }
  }
}
