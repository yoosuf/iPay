import { v4 as uuidv4 } from 'uuid';
import { PostingLine } from '../value-objects/posting-line.value-object';
import { EntryDirection } from '../../entities/ledger-entry.entity';
import { Money } from '../../../payments/domain/value-objects/money.value-object';
import { JournalEntryCreatedDomainEvent } from '../events/ledger-domain-events';

export class UnbalancedJournalEntryException extends Error {
  constructor(debitsMinor: number, creditsMinor: number, currency: string) {
    super(
      `Double-Entry Invariant Violation: Total Debits (${debitsMinor} minor units) does not equal Total Credits (${creditsMinor} minor units) in currency ${currency}`,
    );
    this.name = 'UnbalancedJournalEntryException';
  }
}

export class JournalEntryAggregate {
  private readonly _lines: PostingLine[] = [];
  private readonly _domainEvents: unknown[] = [];

  constructor(
    public readonly id: string,
    public readonly tenantId: string,
    public readonly journalId: string,
    public readonly transactionReference: string,
    public readonly currency: string,
    public readonly createdAt: Date = new Date(),
  ) {}

  get lines(): ReadonlyArray<PostingLine> {
    return Object.freeze([...this._lines]);
  }

  get domainEvents(): ReadonlyArray<unknown> {
    return Object.freeze([...this._domainEvents]);
  }

  clearDomainEvents(): void {
    this._domainEvents.length = 0;
  }

  /**
   * Adds a balanced set of posting lines, strictly verifying the double-entry invariant:
   * sum(Debits) == sum(Credits)
   */
  addLines(lines: PostingLine[]): void {
    if (lines.length < 2) {
      throw new Error('A double-entry JournalEntry must contain at least 2 posting lines');
    }

    let totalDebitsMinor = 0;
    let totalCreditsMinor = 0;

    for (const line of lines) {
      if (line.money.currency !== this.currency) {
        throw new Error(
          `Posting line currency ${line.money.currency} does not match Journal currency ${this.currency}`,
        );
      }
      if (line.isDebit()) {
        totalDebitsMinor += line.money.toMinorUnits();
      } else {
        totalCreditsMinor += line.money.toMinorUnits();
      }
    }

    if (totalDebitsMinor !== totalCreditsMinor) {
      throw new UnbalancedJournalEntryException(totalDebitsMinor, totalCreditsMinor, this.currency);
    }

    for (const line of lines) {
      this._lines.push(line);
    }

    const totalMoney = Money.fromMinorUnits(totalDebitsMinor, this.currency);
    this._domainEvents.push(
      new JournalEntryCreatedDomainEvent(
        this.tenantId,
        this.journalId,
        this.transactionReference,
        totalMoney,
        this._lines.length,
        this.createdAt,
      ),
    );
  }

  /**
   * Domain Factory: creates a balanced multi-party revenue split for an authorization/capture.
   * e.g. Debit Gateway Clearing 100%, Credit Creator Wallet (80%), Credit Platform Commission (20%).
   */
  static createSplitCapture(params: {
    tenantId: string;
    journalId?: string;
    transactionReference: string;
    totalAmount: Money;
    creatorAccountCode: string;
    gatewayAccountCode: string;
    commissionAccountCode: string;
    commissionRatePct?: number; // Defaults to 20%
  }): {
    aggregate: JournalEntryAggregate;
    creatorShare: Money;
    platformCommission: Money;
  } {
    const journalId = params.journalId || `JRN-${Date.now()}-${uuidv4().slice(0, 8)}`;
    const aggregate = new JournalEntryAggregate(
      uuidv4(),
      params.tenantId,
      journalId,
      params.transactionReference,
      params.totalAmount.currency,
    );

    const commissionRate = (params.commissionRatePct ?? 20.0) / 100.0;
    const totalMinor = params.totalAmount.toMinorUnits();

    // Minor-unit arithmetic to eliminate float rounding errors
    const commissionMinor = Math.round(totalMinor * commissionRate);
    const creatorMinor = totalMinor - commissionMinor;

    const commissionMoney = Money.fromMinorUnits(commissionMinor, params.totalAmount.currency);
    const creatorMoney = Money.fromMinorUnits(creatorMinor, params.totalAmount.currency);

    const lines: PostingLine[] = [
      // 1. Debit Gateway Clearing (Settlement receivable from Acquirer)
      new PostingLine(
        params.gatewayAccountCode,
        EntryDirection.DEBIT,
        params.totalAmount,
        `Clearing settlement receivable from acquirer for charge ${params.transactionReference}`,
      ),
      // 2. Credit Creator Wallet (Net creator earnings)
      new PostingLine(
        params.creatorAccountCode,
        EntryDirection.CREDIT,
        creatorMoney,
        `Net earnings credited to creator wallet (${100 - (params.commissionRatePct ?? 20)}% split)`,
      ),
      // 3. Credit Platform Commission
      new PostingLine(
        params.commissionAccountCode,
        EntryDirection.CREDIT,
        commissionMoney,
        `Platform commission revenue (${params.commissionRatePct ?? 20}% split)`,
      ),
    ];

    aggregate.addLines(lines);

    return {
      aggregate,
      creatorShare: creatorMoney,
      platformCommission: commissionMoney,
    };
  }
}
