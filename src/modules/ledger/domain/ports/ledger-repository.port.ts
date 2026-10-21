import { JournalEntryAggregate } from '../aggregates/journal-entry.aggregate';
import { LedgerAccountEntity, LedgerAccountType } from '../../entities/ledger-account.entity';
import { Money } from '../../../payments/domain/value-objects/money.value-object';

export const LEDGER_REPOSITORY = Symbol('LEDGER_REPOSITORY');

export interface LedgerRepositoryPort {
  saveJournalEntry(aggregate: JournalEntryAggregate): Promise<void>;
  getAccount(accountCode: string): Promise<LedgerAccountEntity | null>;
  getOrCreateAccount(
    tenantId: string,
    accountCode: string,
    type: LedgerAccountType,
    currency: string,
  ): Promise<LedgerAccountEntity>;
  executeAtomicPayout(
    tenantId: string,
    accountCode: string,
    amount: Money,
    destinationRail: string,
  ): Promise<{ payoutId: string; remainingBalance: number }>;
}
