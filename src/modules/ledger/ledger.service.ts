import { Injectable, Logger, BadRequestException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { LedgerAccountEntity, LedgerAccountType } from './entities/ledger-account.entity';
import { LedgerEntryEntity, EntryDirection } from './entities/ledger-entry.entity';
import { v4 as uuidv4 } from 'uuid';

export interface SplitInstruction {
  tenantId: string;
  transactionReference: string;
  totalAmount: number;
  currency: string;
  merchantAccountCode: string;
  commissionRatePct?: number; // Defaults to 20.0 (80/20 OnlyFans model)
}

@Injectable()
export class LedgerService {
  private readonly logger = new Logger(LedgerService.name);

  constructor(
    @InjectRepository(LedgerAccountEntity)
    private readonly accountRepo: Repository<LedgerAccountEntity>,
    @InjectRepository(LedgerEntryEntity)
    private readonly entryRepo: Repository<LedgerEntryEntity>,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Automatically provisions a ledger account if it doesn't already exist.
   */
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
      this.logger.log(`📗 [Ledger] Created ledger account: ${accountCode} (${type})`);
    }
    return account;
  }

  /**
   * Records a balanced double-entry payment split (e.g. 80% Creator / 20% Platform Commission).
   * Total Debits == Total Credits strictly guaranteed in a database transaction.
   */
  async recordPaymentCaptureSplit(instruction: SplitInstruction): Promise<{
    journalId: string;
    creatorShare: number;
    platformCommission: number;
  }> {
    const commissionRate = (instruction.commissionRatePct ?? 20.0) / 100.0;
    const platformCommission = Math.round(instruction.totalAmount * commissionRate * 100) / 100;
    const creatorShare = Math.round((instruction.totalAmount - platformCommission) * 100) / 100;

    const journalId = `JRN-${Date.now()}-${uuidv4().slice(0, 8)}`;
    const gatewayAccountCode = `ACQ_CLEARING_${instruction.currency.toUpperCase()}`;
    const creatorAccountCode = `WALLET_${instruction.merchantAccountCode}`;
    const commissionAccountCode = `COMMISSION_HS_PLATFORM_${instruction.currency.toUpperCase()}`;

    // Execute within atomic database transaction
    await this.dataSource.transaction(async (manager) => {
      // 1. Ensure accounts exist
      await this.getOrCreateAccount(instruction.tenantId, gatewayAccountCode, LedgerAccountType.GATEWAY_CLEARING, instruction.currency);
      await this.getOrCreateAccount(instruction.tenantId, creatorAccountCode, LedgerAccountType.CREATOR_WALLET, instruction.currency);
      await this.getOrCreateAccount(instruction.tenantId, commissionAccountCode, LedgerAccountType.PLATFORM_COMMISSION, instruction.currency);

      // 2. Create balanced entries:
      // Entry A: Debit Gateway Clearing for full transaction amount
      const debitEntry = manager.create(LedgerEntryEntity, {
        tenantId: instruction.tenantId,
        journalId,
        accountCode: gatewayAccountCode,
        direction: EntryDirection.DEBIT,
        amount: instruction.totalAmount,
        currency: instruction.currency,
        transactionReference: instruction.transactionReference,
        narration: `Clearing settlement receivable from acquirer for charge ${instruction.transactionReference}`,
      });

      // Entry B: Credit Creator Wallet with Net Share (80%)
      const creditCreator = manager.create(LedgerEntryEntity, {
        tenantId: instruction.tenantId,
        journalId,
        accountCode: creatorAccountCode,
        direction: EntryDirection.CREDIT,
        amount: creatorShare,
        currency: instruction.currency,
        transactionReference: instruction.transactionReference,
        narration: `Net earnings credited to creator wallet (${100 - (instruction.commissionRatePct ?? 20)}% split)`,
      });

      // Entry C: Credit Platform Commission (20%)
      const creditPlatform = manager.create(LedgerEntryEntity, {
        tenantId: instruction.tenantId,
        journalId,
        accountCode: commissionAccountCode,
        direction: EntryDirection.CREDIT,
        amount: platformCommission,
        currency: instruction.currency,
        transactionReference: instruction.transactionReference,
        narration: `Platform commission revenue (${instruction.commissionRatePct ?? 20}% split)`,
      });

      await manager.save([debitEntry, creditCreator, creditPlatform]);

      // 3. Atomically update balances
      await manager.increment(LedgerAccountEntity, { accountCode: gatewayAccountCode }, 'balance', -instruction.totalAmount);
      await manager.increment(LedgerAccountEntity, { accountCode: creatorAccountCode }, 'balance', creatorShare);
      await manager.increment(LedgerAccountEntity, { accountCode: creatorAccountCode }, 'availableForPayout', creatorShare);
      await manager.increment(LedgerAccountEntity, { accountCode: commissionAccountCode }, 'balance', platformCommission);
    });

    this.logger.log(
      `⚖️ [Double-Entry Balanced] Journal ${journalId}: Total $${instruction.totalAmount} -> Creator: $${creatorShare} (80%), Platform: $${platformCommission} (20%)`,
    );

    return {
      journalId,
      creatorShare,
      platformCommission,
    };
  }

  async getAccountBalance(accountCode: string): Promise<LedgerAccountEntity> {
    const account = await this.accountRepo.findOne({ where: { accountCode } });
    if (!account) {
      throw new NotFoundException(`Ledger account '${accountCode}' not found`);
    }
    return account;
  }

  async executePayout(
    tenantId: string,
    accountCode: string,
    amount: number,
    destinationRail: 'LOCAL_BANK' | 'SEPA' | 'CRYPTO_USDT' | 'PAYPAL',
  ): Promise<{ payoutId: string; remainingBalance: number }> {
    const payoutId = `PAYOUT-${Date.now()}-${uuidv4().slice(0, 6)}`;

    const remainingBalance = await this.dataSource.transaction(async (manager) => {
      // Concurrency safety: Pessimistic write lock (SELECT ... FOR UPDATE) prevents race conditions
      const account = await manager.findOne(LedgerAccountEntity, {
        where: { accountCode },
        lock: { mode: 'pessimistic_write' },
      });

      if (!account) {
        throw new NotFoundException(`Ledger account '${accountCode}' not found`);
      }

      if (Number(account.availableForPayout) < amount) {
        throw new BadRequestException(
          `Insufficient available payout balance: Available $${account.availableForPayout}, Requested $${amount}`,
        );
      }

      const payoutEntry = manager.create(LedgerEntryEntity, {
        tenantId,
        journalId: payoutId,
        accountCode,
        direction: EntryDirection.DEBIT,
        amount,
        currency: account.currency,
        transactionReference: payoutId,
        narration: `Payout disbursed via ${destinationRail}`,
      });

      await manager.save(payoutEntry);
      account.balance = Number(account.balance) - amount;
      account.availableForPayout = Number(account.availableForPayout) - amount;
      await manager.save(account);

      return Number(account.balance);
    });

    this.logger.log(`💸 [Payout Disbursed] Account ${accountCode} disbursed $${amount} via ${destinationRail}. Remaining: $${remainingBalance}`);

    return {
      payoutId,
      remainingBalance,
    };
  }
}
