import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { LedgerRepositoryPort } from '../domain/ports/ledger-repository.port';
import { JournalEntryAggregate } from '../domain/aggregates/journal-entry.aggregate';
import { LedgerAccountEntity, LedgerAccountType } from '../entities/ledger-account.entity';
import { LedgerEntryEntity, EntryDirection } from '../entities/ledger-entry.entity';
import { Money } from '../../payments/domain/value-objects/money.value-object';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class TypeormLedgerRepository implements LedgerRepositoryPort {
  private readonly logger = new Logger(TypeormLedgerRepository.name);

  constructor(
    @InjectRepository(LedgerAccountEntity)
    private readonly accountRepo: Repository<LedgerAccountEntity>,
    @InjectRepository(LedgerEntryEntity)
    private readonly entryRepo: Repository<LedgerEntryEntity>,
    private readonly dataSource: DataSource,
  ) {}

  async getAccount(accountCode: string): Promise<LedgerAccountEntity | null> {
    return this.accountRepo.findOne({ where: { accountCode } });
  }

  async getOrCreateAccount(
    tenantId: string,
    accountCode: string,
    type: LedgerAccountType,
    currency = 'USD',
  ): Promise<LedgerAccountEntity> {
    let account = await this.accountRepo.findOne({ where: { accountCode } });
    if (!account) {
      account = this.accountRepo.create({
        tenantId,
        accountCode,
        accountName: `${type} Account [${accountCode}]`,
        type,
        currency,
        balance: 0.0,
        availableForPayout: 0.0,
      });
      account = await this.accountRepo.save(account);
      this.logger.log(`📗 [Ledger Repo] Provisioned account: ${accountCode} (${type})`);
    }
    return account;
  }

  async saveJournalEntry(aggregate: JournalEntryAggregate): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const entryEntities: LedgerEntryEntity[] = [];

      for (const line of aggregate.lines) {
        // Ensure account exists
        await this.getOrCreateAccount(
          aggregate.tenantId,
          line.accountCode,
          LedgerAccountType.CREATOR_WALLET,
          line.money.currency,
        );

        const entry = manager.create(LedgerEntryEntity, {
          tenantId: aggregate.tenantId,
          journalId: aggregate.journalId,
          accountCode: line.accountCode,
          direction: line.direction,
          amount: line.money.amount,
          currency: line.money.currency,
          transactionReference: aggregate.transactionReference,
          narration: line.narration,
        });
        entryEntities.push(entry);
      }

      await manager.save(entryEntities);

      // Atomically update account balances
      for (const line of aggregate.lines) {
        const delta = line.isCredit() ? line.money.amount : -line.money.amount;
        await manager.increment(
          LedgerAccountEntity,
          { accountCode: line.accountCode },
          'balance',
          delta,
        );
        if (line.isCredit()) {
          await manager.increment(
            LedgerAccountEntity,
            { accountCode: line.accountCode },
            'availableForPayout',
            line.money.amount,
          );
        }
      }
    });
  }

  async executeAtomicPayout(
    tenantId: string,
    accountCode: string,
    amount: Money,
    destinationRail: string,
  ): Promise<{ payoutId: string; remainingBalance: number }> {
    const payoutId = `PAYOUT-${Date.now()}-${uuidv4().slice(0, 6)}`;

    return this.dataSource.transaction(async (manager) => {
      // Concurrency safety: Pessimistic write lock (SELECT ... FOR UPDATE)
      const account = await manager.findOne(LedgerAccountEntity, {
        where: { accountCode },
        lock: { mode: 'pessimistic_write' },
      });

      if (!account) {
        throw new NotFoundException(`Ledger account '${accountCode}' not found`);
      }

      if (Number(account.availableForPayout) < amount.amount) {
        throw new BadRequestException(
          `Insufficient available payout balance: Available $${account.availableForPayout}, Requested $${amount.amount}`,
        );
      }

      const payoutEntry = manager.create(LedgerEntryEntity, {
        tenantId,
        journalId: payoutId,
        accountCode,
        direction: EntryDirection.DEBIT,
        amount: amount.amount,
        currency: account.currency,
        transactionReference: payoutId,
        narration: `Payout disbursed via ${destinationRail}`,
      });

      await manager.save(payoutEntry);
      account.balance = Number(account.balance) - amount.amount;
      account.availableForPayout = Number(account.availableForPayout) - amount.amount;
      await manager.save(account);

      return {
        payoutId,
        remainingBalance: Number(account.balance),
      };
    });
  }
}
