import { Test, TestingModule } from '@nestjs/testing';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { LedgerService } from './ledger.service';
import { LEDGER_REPOSITORY, LedgerRepositoryPort } from './domain/ports/ledger-repository.port';
import { LedgerAccountEntity, LedgerAccountType } from './entities/ledger-account.entity';
import { Money } from '../payments/domain/value-objects/money.value-object';

describe('LedgerService (DDD & Double-Entry Accounting)', () => {
  let service: LedgerService;
  let mockRepo: jest.Mocked<LedgerRepositoryPort>;
  let mockEventEmitter: jest.Mocked<EventEmitter2>;

  beforeEach(async () => {
    mockRepo = {
      saveJournalEntry: jest.fn().mockResolvedValue(undefined),
      getAccount: jest.fn(),
      getOrCreateAccount: jest.fn().mockImplementation(async (tenantId, accountCode, type, currency) => {
        const entity = new LedgerAccountEntity();
        entity.tenantId = tenantId;
        entity.accountCode = accountCode;
        entity.type = type;
        entity.currency = currency;
        entity.balance = 1000;
        entity.availableForPayout = 1000;
        return entity;
      }),
      executeAtomicPayout: jest.fn().mockResolvedValue({ payoutId: 'PAYOUT-123', remainingBalance: 950 }),
    };

    mockEventEmitter = {
      emit: jest.fn(),
    } as unknown as jest.Mocked<EventEmitter2>;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LedgerService,
        {
          provide: LEDGER_REPOSITORY,
          useValue: mockRepo,
        },
        {
          provide: EventEmitter2,
          useValue: mockEventEmitter,
        },
      ],
    }).compile();

    service = module.get<LedgerService>(LedgerService);
  });

  it('should record payment capture split with 80/20 proportions', async () => {
    const result = await service.recordPaymentCaptureSplit({
      tenantId: '00000000-0000-0000-0000-000000000001',
      transactionReference: 'TX-SPLIT-101',
      totalAmount: 100.0,
      currency: 'USD',
      merchantAccountCode: 'MA_CREATOR_BOB',
      commissionRatePct: 20.0,
    });

    expect(result.creatorShare).toBe(80.0);
    expect(result.platformCommission).toBe(20.0);
    expect(mockRepo.saveJournalEntry).toHaveBeenCalledTimes(1);
    expect(mockEventEmitter.emit).toHaveBeenCalled();
  });

  it('should execute payout and emit PayoutDisbursedDomainEvent', async () => {
    const payout = await service.executePayout(
      '00000000-0000-0000-0000-000000000001',
      'WALLET_MA_CREATOR_BOB',
      50.0,
      'CRYPTO_USDT',
    );

    expect(payout.payoutId).toBe('PAYOUT-123');
    expect(payout.remainingBalance).toBe(950);
    expect(mockRepo.executeAtomicPayout).toHaveBeenCalledWith(
      '00000000-0000-0000-0000-000000000001',
      'WALLET_MA_CREATOR_BOB',
      expect.any(Money),
      'CRYPTO_USDT',
    );
    expect(mockEventEmitter.emit).toHaveBeenCalled();
  });

  it('should get account balance', async () => {
    const account = new LedgerAccountEntity();
    account.accountCode = 'WALLET_ALICE';
    account.balance = 500;
    mockRepo.getAccount.mockResolvedValue(account);

    const res = await service.getAccountBalance('WALLET_ALICE');
    expect(res.accountCode).toBe('WALLET_ALICE');
    expect(res.balance).toBe(500);
  });
});
