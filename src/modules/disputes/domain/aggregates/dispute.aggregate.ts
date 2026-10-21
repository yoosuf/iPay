import { v4 as uuidv4 } from 'uuid';
import { DisputeStatus } from '../../entities/dispute.entity';
import { Money } from '../../../payments/domain/value-objects/money.value-object';
import {
  DisputeIngestedDomainEvent,
  DisputeDefusedDomainEvent,
  DisputeEvidenceSubmittedDomainEvent,
  DisputeResolvedDomainEvent,
} from '../events/dispute-domain-events';

export type DisputeSource = 'ETHOCA' | 'VERIFI' | 'VISA_VROL' | 'MASTERCARD_MCOM';

export class DisputeAggregate {
  private _status: DisputeStatus;
  private _evidence: Record<string, unknown>;
  private readonly _domainEvents: unknown[] = [];

  constructor(
    public readonly id: string,
    public readonly tenantId: string,
    public readonly disputeReference: string,
    public readonly transactionReference: string,
    public readonly amount: Money,
    public readonly reasonCode: string,
    public readonly source: DisputeSource,
    public readonly has3DSLiabilityShift: boolean,
    status?: DisputeStatus,
    evidence: Record<string, unknown> = {},
    public readonly createdAt: Date = new Date(),
  ) {
    if (amount.amount <= 0) {
      throw new Error(`Dispute amount must be positive (> 0), got: ${amount.amount}`);
    }

    const isPreAlert = source === 'ETHOCA' || source === 'VERIFI';
    this._status = status ?? (isPreAlert ? DisputeStatus.PRE_ALERT_RECEIVED : DisputeStatus.CHARGEBACK_OPEN);
    this._evidence = { ...evidence };
  }

  get status(): DisputeStatus {
    return this._status;
  }

  get evidence(): Readonly<Record<string, unknown>> {
    return Object.freeze({ ...this._evidence });
  }

  get domainEvents(): ReadonlyArray<unknown> {
    return Object.freeze([...this._domainEvents]);
  }

  clearDomainEvents(): void {
    this._domainEvents.length = 0;
  }

  /**
   * Pre-Chargeback Deflection:
   * When an Ethoca / Verifi early warning alert arrives, defuse it by refunding
   * before the customer's issuing bank initiates a formal chargeback.
   * Eliminates the $15-$25 dispute fee and protects merchant dispute ratios.
   */
  defuseWithRefund(): void {
    if (this._status !== DisputeStatus.PRE_ALERT_RECEIVED) {
      throw new Error(`Cannot defuse dispute with status ${this._status}`);
    }

    this._status = DisputeStatus.DEFLECTED_AUTO_REFUNDED;
    this._domainEvents.push(
      new DisputeDefusedDomainEvent(
        this.disputeReference,
        this.transactionReference,
        this.amount,
        this.source,
      ),
    );
  }

  /**
   * Compiles and submits representment evidence back to the acquirer/network.
   * If EMV 3DS liability shift was secured, automatically injects proof of liability shift.
   */
  submitEvidence(evidenceData: Record<string, unknown>): void {
    if (this._status === DisputeStatus.WON || this._status === DisputeStatus.LOST) {
      throw new Error(`Cannot submit evidence for already resolved dispute: ${this._status}`);
    }

    this._evidence = {
      ...this._evidence,
      ...evidenceData,
      ...(this.has3DSLiabilityShift
        ? {
            liabilityShiftProof: {
              type: 'EMV_3DS_SCA_LIABILITY_SHIFT',
              status: 'VERIFIED',
              note: 'Transaction verified via 3DS Strong Customer Authentication. Chargeback liability shifted to card issuer under network operating rules.',
            },
          }
        : {}),
      submittedAt: new Date().toISOString(),
    };

    this._status = DisputeStatus.REPRESENTMENT_SUBMITTED;
    this._domainEvents.push(
      new DisputeEvidenceSubmittedDomainEvent(
        this.disputeReference,
        this.transactionReference,
        Object.keys(this._evidence),
      ),
    );
  }

  /**
   * Resolves the dispute outcome following acquirer/network arbitration.
   */
  resolve(outcome: 'WON' | 'LOST'): void {
    this._status = outcome === 'WON' ? DisputeStatus.WON : DisputeStatus.LOST;
    this._domainEvents.push(
      new DisputeResolvedDomainEvent(
        this.disputeReference,
        outcome,
        this.amount,
      ),
    );
  }

  /**
   * Factory: Ingests an incoming dispute or early warning alert.
   */
  static ingest(params: {
    tenantId: string;
    transactionReference: string;
    amount: Money;
    reasonCode: string;
    source: DisputeSource;
    has3DSLiabilityShift?: boolean;
    disputeReference?: string;
  }): DisputeAggregate {
    const disputeReference = params.disputeReference || `DSP-${Date.now()}-${uuidv4().slice(0, 6)}`;
    const id = uuidv4();

    const aggregate = new DisputeAggregate(
      id,
      params.tenantId,
      disputeReference,
      params.transactionReference,
      params.amount,
      params.reasonCode,
      params.source,
      params.has3DSLiabilityShift ?? false,
    );

    aggregate._domainEvents.push(
      new DisputeIngestedDomainEvent(
        aggregate.id,
        aggregate.disputeReference,
        aggregate.transactionReference,
        aggregate.amount,
        aggregate.source,
        aggregate.reasonCode,
        aggregate.has3DSLiabilityShift,
      ),
    );

    return aggregate;
  }
}
