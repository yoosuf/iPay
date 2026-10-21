import { Money } from '../../../payments/domain/value-objects/money.value-object';

export class JournalEntryCreatedDomainEvent {
  static readonly EVENT_NAME = 'ledger.journal-entry.created';

  constructor(
    public readonly tenantId: string,
    public readonly journalId: string,
    public readonly transactionReference: string,
    public readonly totalAmount: Money,
    public readonly linesCount: number,
    public readonly occurredAt: Date = new Date(),
  ) {}
}

export class PayoutDisbursedDomainEvent {
  static readonly EVENT_NAME = 'ledger.payout.disbursed';

  constructor(
    public readonly tenantId: string,
    public readonly payoutId: string,
    public readonly accountCode: string,
    public readonly amount: Money,
    public readonly destinationRail: string,
    public readonly remainingBalance: Money,
    public readonly occurredAt: Date = new Date(),
  ) {}
}
