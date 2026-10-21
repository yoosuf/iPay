import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PaymentCapturedEvent, PaymentDeclinedEvent, PaymentRefundedEvent } from '../../common/events/domain-events';

@Injectable()
export class MetricsService {
  private readonly logger = new Logger(MetricsService.name);

  // Counters
  private readonly paymentTransactions = new Map<string, number>();
  private readonly paymentVolume = new Map<string, number>();
  private readonly cascadeAttempts = new Map<string, number>();
  private readonly declineCounters = new Map<string, number>();
  private readonly refundCounters = new Map<string, number>();

  // Gauges
  private activeSubscriptionsCount = 0;

  /**
   * Increments a labeled counter metric.
   */
  incrementCounter(metricMap: Map<string, number>, labelsKey: string, delta = 1): void {
    const current = metricMap.get(labelsKey) || 0;
    metricMap.set(labelsKey, current + delta);
  }

  recordTransaction(status: 'CAPTURED' | 'DECLINED', currency: string, gateway: string, amount: number): void {
    const key = `status="${status}",currency="${currency}",gateway="${gateway}"`;
    this.incrementCounter(this.paymentTransactions, key, 1);
    if (status === 'CAPTURED') {
      const volKey = `currency="${currency}",gateway="${gateway}"`;
      this.incrementCounter(this.paymentVolume, volKey, amount);
    }
  }

  recordCascade(rule: string, finalGateway: string, attemptsCount: number): void {
    const key = `rule="${rule}",final_gateway="${finalGateway}",attempts="${attemptsCount}"`;
    this.incrementCounter(this.cascadeAttempts, key, 1);
  }

  recordDecline(gateway: string, errorCode: string, declineType: 'SOFT' | 'HARD'): void {
    const key = `gateway="${gateway}",error_code="${errorCode}",decline_type="${declineType}"`;
    this.incrementCounter(this.declineCounters, key, 1);
  }

  recordRefund(currency: string, amount: number): void {
    const key = `currency="${currency}",status="COMPLETED"`;
    this.incrementCounter(this.refundCounters, key, amount);
  }

  setActiveSubscriptions(count: number): void {
    this.activeSubscriptionsCount = count;
  }

  @OnEvent(PaymentCapturedEvent.EVENT_NAME, { async: true })
  handlePaymentCaptured(event: PaymentCapturedEvent): void {
    this.recordTransaction('CAPTURED', event.currency, event.gatewayCode || 'UNKNOWN', event.amount);
  }

  @OnEvent(PaymentDeclinedEvent.EVENT_NAME, { async: true })
  handlePaymentDeclined(event: PaymentDeclinedEvent): void {
    this.recordTransaction('DECLINED', event.currency, event.initialGateway || 'UNKNOWN', event.amount);
    this.recordDecline(event.initialGateway || 'UNKNOWN', event.errorCode || 'generic_decline', 'SOFT');
  }

  @OnEvent(PaymentRefundedEvent.EVENT_NAME, { async: true })
  handlePaymentRefunded(event: PaymentRefundedEvent): void {
    this.recordRefund(event.currency, event.amount);
  }

  /**
   * Generates standard Prometheus text-based exposition format.
   */
  getPrometheusMetrics(): string {
    const lines: string[] = [];

    // Header comments
    lines.push('# HELP hs_payment_transactions_total Total count of payment transactions processed by status, currency, and gateway');
    lines.push('# TYPE hs_payment_transactions_total counter');
    if (this.paymentTransactions.size === 0) {
      lines.push('hs_payment_transactions_total{status="CAPTURED",currency="USD",gateway="INIT"} 0');
    } else {
      for (const [labels, val] of this.paymentTransactions.entries()) {
        lines.push(`hs_payment_transactions_total{${labels}} ${val}`);
      }
    }

    lines.push('');
    lines.push('# HELP hs_payment_volume_total Total captured transaction volume by currency and gateway');
    lines.push('# TYPE hs_payment_volume_total counter');
    if (this.paymentVolume.size === 0) {
      lines.push('hs_payment_volume_total{currency="USD",gateway="INIT"} 0');
    } else {
      for (const [labels, val] of this.paymentVolume.entries()) {
        lines.push(`hs_payment_volume_total{${labels}} ${val.toFixed(2)}`);
      }
    }

    lines.push('');
    lines.push('# HELP hs_cascade_attempts_total Total count of intelligent multi-acquirer cascade attempts');
    lines.push('# TYPE hs_cascade_attempts_total counter');
    for (const [labels, val] of this.cascadeAttempts.entries()) {
      lines.push(`hs_cascade_attempts_total{${labels}} ${val}`);
    }

    lines.push('');
    lines.push('# HELP hs_declines_total Total payment declines categorized by gateway and error code');
    lines.push('# TYPE hs_declines_total counter');
    for (const [labels, val] of this.declineCounters.entries()) {
      lines.push(`hs_declines_total{${labels}} ${val}`);
    }

    lines.push('');
    lines.push('# HELP hs_refunds_total Total refund volume processed');
    lines.push('# TYPE hs_refunds_total counter');
    for (const [labels, val] of this.refundCounters.entries()) {
      lines.push(`hs_refunds_total{${labels}} ${val.toFixed(2)}`);
    }

    lines.push('');
    lines.push('# HELP hs_active_subscriptions Current gauge of active recurring subscriptions');
    lines.push('# TYPE hs_active_subscriptions gauge');
    lines.push(`hs_active_subscriptions ${this.activeSubscriptionsCount}`);

    lines.push('');
    return lines.join('\n');
  }
}
