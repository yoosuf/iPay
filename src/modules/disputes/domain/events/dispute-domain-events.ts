import { Money } from '../../../payments/domain/value-objects/money.value-object';
import { DisputeStatus } from '../../entities/dispute.entity';

export class DisputeIngestedDomainEvent {
  static readonly EVENT_NAME = 'dispute.ingested';
  constructor(
    public readonly disputeId: string,
    public readonly disputeReference: string,
    public readonly transactionReference: string,
    public readonly amount: Money,
    public readonly source: string,
    public readonly reasonCode: string,
    public readonly has3DSLiabilityShift: boolean,
    public readonly occurredAt: Date = new Date(),
  ) {}
}

export class DisputeDefusedDomainEvent {
  static readonly EVENT_NAME = 'dispute.defused_by_refund';
  constructor(
    public readonly disputeReference: string,
    public readonly transactionReference: string,
    public readonly refundedAmount: Money,
    public readonly source: string,
    public readonly occurredAt: Date = new Date(),
  ) {}
}

export class DisputeEvidenceSubmittedDomainEvent {
  static readonly EVENT_NAME = 'dispute.evidence_submitted';
  constructor(
    public readonly disputeReference: string,
    public readonly transactionReference: string,
    public readonly evidenceKeys: string[],
    public readonly occurredAt: Date = new Date(),
  ) {}
}

export class DisputeResolvedDomainEvent {
  static readonly EVENT_NAME = 'dispute.resolved';
  constructor(
    public readonly disputeReference: string,
    public readonly outcome: 'WON' | 'LOST',
    public readonly amount: Money,
    public readonly occurredAt: Date = new Date(),
  ) {}
}
