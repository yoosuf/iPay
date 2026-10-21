import { DisputeAggregate } from './dispute.aggregate';
import { DisputeStatus } from '../../entities/dispute.entity';
import { Money } from '../../../payments/domain/value-objects/money.value-object';
import {
  DisputeIngestedDomainEvent,
  DisputeDefusedDomainEvent,
  DisputeEvidenceSubmittedDomainEvent,
  DisputeResolvedDomainEvent,
} from '../events/dispute-domain-events';

describe('DisputeAggregate (DDD Fraud & Dispute Invariants)', () => {
  it('should ingest Ethoca pre-alert in PRE_ALERT_RECEIVED status', () => {
    const dispute = DisputeAggregate.ingest({
      tenantId: 'tenant-1',
      transactionReference: 'TX-ETHOCA-01',
      amount: new Money(49.99, 'USD'),
      reasonCode: 'FRAUD_SUSPECTED',
      source: 'ETHOCA',
    });

    expect(dispute.status).toBe(DisputeStatus.PRE_ALERT_RECEIVED);
    expect(dispute.amount.amount).toBe(49.99);
    expect(dispute.domainEvents.some((e) => e instanceof DisputeIngestedDomainEvent)).toBe(true);
  });

  it('should ingest Visa VROL chargeback in CHARGEBACK_OPEN status', () => {
    const dispute = DisputeAggregate.ingest({
      tenantId: 'tenant-1',
      transactionReference: 'TX-VISA-01',
      amount: new Money(120.0, 'USD'),
      reasonCode: '10.4_OTHER_FRAUD',
      source: 'VISA_VROL',
      has3DSLiabilityShift: true,
    });

    expect(dispute.status).toBe(DisputeStatus.CHARGEBACK_OPEN);
    expect(dispute.has3DSLiabilityShift).toBe(true);
  });

  it('should defuse Ethoca pre-alert with refund to prevent formal chargeback', () => {
    const dispute = DisputeAggregate.ingest({
      tenantId: 'tenant-1',
      transactionReference: 'TX-DEFUSE-01',
      amount: new Money(50.0, 'USD'),
      reasonCode: 'FRAUD_SUSPECTED',
      source: 'ETHOCA',
    });

    dispute.defuseWithRefund();
    expect(dispute.status).toBe(DisputeStatus.DEFLECTED_AUTO_REFUNDED);
    expect(dispute.domainEvents.some((e) => e instanceof DisputeDefusedDomainEvent)).toBe(true);
  });

  it('should submit representment evidence with automatic 3DS liability shift proof', () => {
    const dispute = DisputeAggregate.ingest({
      tenantId: 'tenant-1',
      transactionReference: 'TX-REPRESENT-01',
      amount: new Money(99.0, 'USD'),
      reasonCode: '10.4_OTHER_FRAUD',
      source: 'VISA_VROL',
      has3DSLiabilityShift: true,
    });

    dispute.submitEvidence({
      ipAddress: '203.0.113.195',
      deliveryProof: 'FedEx Tracking #123456789',
    });

    expect(dispute.status).toBe(DisputeStatus.REPRESENTMENT_SUBMITTED);
    expect(dispute.evidence.liabilityShiftProof).toBeDefined();
    expect((dispute.evidence.liabilityShiftProof as any).type).toBe('EMV_3DS_SCA_LIABILITY_SHIFT');
    expect(dispute.domainEvents.some((e) => e instanceof DisputeEvidenceSubmittedDomainEvent)).toBe(true);
  });

  it('should resolve dispute as WON or LOST', () => {
    const dispute = DisputeAggregate.ingest({
      tenantId: 'tenant-1',
      transactionReference: 'TX-RESOLVE-01',
      amount: new Money(75.0, 'USD'),
      reasonCode: 'PRODUCT_UNACCEPTABLE',
      source: 'MASTERCARD_MCOM',
    });

    dispute.resolve('WON');
    expect(dispute.status).toBe(DisputeStatus.WON);
    expect(dispute.domainEvents.some((e) => e instanceof DisputeResolvedDomainEvent)).toBe(true);
  });
});
