import { JournalEntryAggregate, UnbalancedJournalEntryException } from './journal-entry.aggregate';
import { PostingLine } from '../value-objects/posting-line.value-object';
import { EntryDirection } from '../../entities/ledger-entry.entity';
import { Money } from '../../../payments/domain/value-objects/money.value-object';
import { JournalEntryCreatedDomainEvent } from '../events/ledger-domain-events';

describe('JournalEntryAggregate (DDD Double-Entry Invariants)', () => {
  it('should enforce double-entry balance invariant: Debits == Credits', () => {
    const aggregate = new JournalEntryAggregate(
      'je-1',
      'tenant-1',
      'JRN-100',
      'TX-100',
      'USD',
    );

    const lines = [
      new PostingLine('ACQ_CLEARING_USD', EntryDirection.DEBIT, new Money(100, 'USD'), 'Clearing'),
      new PostingLine('WALLET_CREATOR', EntryDirection.CREDIT, new Money(80, 'USD'), 'Creator 80%'),
      new PostingLine('COMMISSION_PLATFORM', EntryDirection.CREDIT, new Money(20, 'USD'), 'Platform 20%'),
    ];

    aggregate.addLines(lines);

    expect(aggregate.lines).toHaveLength(3);
    expect(aggregate.domainEvents).toHaveLength(1);
    expect(aggregate.domainEvents[0]).toBeInstanceOf(JournalEntryCreatedDomainEvent);
  });

  it('should throw UnbalancedJournalEntryException if debits do not match credits', () => {
    const aggregate = new JournalEntryAggregate(
      'je-2',
      'tenant-1',
      'JRN-200',
      'TX-200',
      'USD',
    );

    const unbalancedLines = [
      new PostingLine('ACQ_CLEARING_USD', EntryDirection.DEBIT, new Money(100, 'USD')),
      new PostingLine('WALLET_CREATOR', EntryDirection.CREDIT, new Money(80, 'USD')),
      new PostingLine('COMMISSION_PLATFORM', EntryDirection.CREDIT, new Money(15, 'USD')), // Missing 5 USD!
    ];

    expect(() => aggregate.addLines(unbalancedLines)).toThrow(UnbalancedJournalEntryException);
  });

  it('should throw if fewer than 2 posting lines are supplied', () => {
    const aggregate = new JournalEntryAggregate(
      'je-3',
      'tenant-1',
      'JRN-300',
      'TX-300',
      'USD',
    );

    const singleLine = [
      new PostingLine('ACQ_CLEARING_USD', EntryDirection.DEBIT, new Money(100, 'USD')),
    ];

    expect(() => aggregate.addLines(singleLine)).toThrow('at least 2 posting lines');
  });

  it('should throw if line currency does not match journal entry currency', () => {
    const aggregate = new JournalEntryAggregate(
      'je-4',
      'tenant-1',
      'JRN-400',
      'TX-400',
      'USD',
    );

    const mismatchedLines = [
      new PostingLine('ACQ_CLEARING_EUR', EntryDirection.DEBIT, new Money(100, 'EUR')),
      new PostingLine('WALLET_CREATOR', EntryDirection.CREDIT, new Money(100, 'USD')),
    ];

    expect(() => aggregate.addLines(mismatchedLines)).toThrow('does not match Journal currency');
  });

  it('should create balanced split capture using static factory', () => {
    const result = JournalEntryAggregate.createSplitCapture({
      tenantId: 'tenant-1',
      transactionReference: 'REF-SPLIT-99',
      totalAmount: new Money(150, 'USD'),
      creatorAccountCode: 'WALLET_ALICE',
      gatewayAccountCode: 'ACQ_CLEARING_USD',
      commissionAccountCode: 'COMMISSION_PLATFORM_USD',
      commissionRatePct: 20,
    });

    expect(result.creatorShare.amount).toBe(120);
    expect(result.platformCommission.amount).toBe(30);
    expect(result.aggregate.lines).toHaveLength(3);
    expect(result.aggregate.domainEvents).toHaveLength(1);
  });
});
