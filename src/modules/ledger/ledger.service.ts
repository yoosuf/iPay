import { Injectable, Logger, Inject, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { LEDGER_REPOSITORY, LedgerRepositoryPort } from './domain/ports/ledger-repository.port';
import { JournalEntryAggregate } from './domain/aggregates/journal-entry.aggregate';
import { LedgerAccountEntity, LedgerAccountType } from './entities/ledger-account.entity';
import { Money } from '../payments/domain/value-objects/money.value-object';
import { PayoutDisbursedDomainEvent } from './domain/events/ledger-domain-events';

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
    @Inject(LEDGER_REPOSITORY)
    private readonly ledgerRepo: LedgerRepositoryPort,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /**
   * Provisions a ledger account if it doesn't already exist.
   */
  async getOrCreateAccount(
    tenantId: string,
    accountCode: string,
    type: LedgerAccountType,
    currency = 'USD',
  ): Promise<LedgerAccountEntity> {
    return this.ledgerRepo.getOrCreateAccount(tenantId, accountCode, type, currency);
  }

  /**
   * Records a balanced double-entry payment split (e.g. 80% Creator / 20% Platform Commission).
   * Double-Entry Invariant (sum Debits == sum Credits) is strictly guaranteed by JournalEntryAggregate.
   */
  async recordPaymentCaptureSplit(instruction: SplitInstruction): Promise<{
    journalId: string;
    creatorShare: number;
    platformCommission: number;
  }> {
    const totalMoney = new Money(instruction.totalAmount, instruction.currency);
    const gatewayAccountCode = `ACQ_CLEARING_${instruction.currency.toUpperCase()}`;
    const creatorAccountCode = `WALLET_${instruction.merchantAccountCode}`;
    const commissionAccountCode = `COMMISSION_HS_PLATFORM_${instruction.currency.toUpperCase()}`;

    // Ensure account prerequisites exist
    await this.ledgerRepo.getOrCreateAccount(instruction.tenantId, gatewayAccountCode, LedgerAccountType.GATEWAY_CLEARING, instruction.currency);
    await this.ledgerRepo.getOrCreateAccount(instruction.tenantId, creatorAccountCode, LedgerAccountType.CREATOR_WALLET, instruction.currency);
    await this.ledgerRepo.getOrCreateAccount(instruction.tenantId, commissionAccountCode, LedgerAccountType.PLATFORM_COMMISSION, instruction.currency);

    // Create and validate aggregate
    const { aggregate, creatorShare, platformCommission } = JournalEntryAggregate.createSplitCapture({
      tenantId: instruction.tenantId,
      transactionReference: instruction.transactionReference,
      totalAmount: totalMoney,
      creatorAccountCode,
      gatewayAccountCode,
      commissionAccountCode,
      commissionRatePct: instruction.commissionRatePct,
    });

    // Persist via Repository Port
    await this.ledgerRepo.saveJournalEntry(aggregate);

    // Dispatch aggregate domain events
    for (const event of aggregate.domainEvents) {
      this.eventEmitter.emit((event as { occurredAt: Date }).constructor.name, event);
    }

    this.logger.log(
      `⚖️ [Double-Entry Balanced] Journal ${aggregate.journalId}: Total ${totalMoney} -> Creator: ${creatorShare} (80%), Platform: ${platformCommission} (20%)`,
    );

    return {
      journalId: aggregate.journalId,
      creatorShare: creatorShare.amount,
      platformCommission: platformCommission.amount,
    };
  }

  async getAccountBalance(accountCode: string): Promise<LedgerAccountEntity> {
    const account = await this.ledgerRepo.getAccount(accountCode);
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
    const money = new Money(amount, 'USD');
    const result = await this.ledgerRepo.executeAtomicPayout(tenantId, accountCode, money, destinationRail);

    this.eventEmitter.emit(
      PayoutDisbursedDomainEvent.EVENT_NAME,
      new PayoutDisbursedDomainEvent(
        tenantId,
        result.payoutId,
        accountCode,
        money,
        destinationRail,
        new Money(result.remainingBalance, 'USD'),
      ),
    );

    this.logger.log(`💸 [Payout Disbursed] Account ${accountCode} disbursed $${amount} via ${destinationRail}. Remaining: $${result.remainingBalance}`);

    return result;
  }
}
