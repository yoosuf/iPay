import { MetricsService } from './metrics.service';
import { PaymentCapturedEvent, PaymentDeclinedEvent } from '../../common/events/domain-events';

describe('MetricsService (Prometheus Telemetry)', () => {
  let service: MetricsService;

  beforeEach(() => {
    service = new MetricsService();
  });

  it('should initialize with baseline Prometheus metrics output', () => {
    const output = service.getPrometheusMetrics();
    expect(output).toContain('# HELP hs_payment_transactions_total');
    expect(output).toContain('# TYPE hs_payment_transactions_total counter');
    expect(output).toContain('hs_active_subscriptions 0');
  });

  it('should record transactions and volume metrics upon payment capture', () => {
    service.recordTransaction('CAPTURED', 'USD', 'STRIPE', 150.0);
    const output = service.getPrometheusMetrics();

    expect(output).toContain('hs_payment_transactions_total{status="CAPTURED",currency="USD",gateway="STRIPE"} 1');
    expect(output).toContain('hs_payment_volume_total{currency="USD",gateway="STRIPE"} 150.00');
  });

  it('should record cascades and declines', () => {
    service.recordCascade('RULE_EUROPE_DOMESTIC', 'CHECKOUT', 2);
    service.recordDecline('STRIPE', 'do_not_honor', 'SOFT');

    const output = service.getPrometheusMetrics();
    expect(output).toContain('hs_cascade_attempts_total{rule="RULE_EUROPE_DOMESTIC",final_gateway="CHECKOUT",attempts="2"} 1');
    expect(output).toContain('hs_declines_total{gateway="STRIPE",error_code="do_not_honor",decline_type="SOFT"} 1');
  });

  it('should process domain event handlers for capture and decline', () => {
    const captureEvent = new PaymentCapturedEvent(
      'tenant-1',
      'MA_GLOBAL_01',
      'REF-TX-01',
      99.5,
      'USD',
      'CHECKOUT',
      'GW-TX-001',
      'WEB_PAY',
    );
    service.handlePaymentCaptured(captureEvent);

    const declineEvent = new PaymentDeclinedEvent(
      'tenant-1',
      'MA_GLOBAL_01',
      'REF-TX-02',
      99.5,
      'USD',
      'NUVEI',
      1,
      'insufficient_funds',
      'Card declined',
    );
    service.handlePaymentDeclined(declineEvent);

    const output = service.getPrometheusMetrics();
    expect(output).toContain('hs_payment_transactions_total{status="CAPTURED",currency="USD",gateway="CHECKOUT"} 1');
    expect(output).toContain('hs_payment_transactions_total{status="DECLINED",currency="USD",gateway="NUVEI"} 1');
    expect(output).toContain('hs_declines_total{gateway="NUVEI",error_code="insufficient_funds",decline_type="SOFT"} 1');
  });
});
