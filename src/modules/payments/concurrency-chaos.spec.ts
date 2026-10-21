import { IdempotencyInterceptor } from '../../common/interceptors/idempotency.interceptor';
import { RedisService } from '../../common/redis/redis.service';
import { ExecutionContext, CallHandler, ConflictException, UnprocessableEntityException } from '@nestjs/common';
import { of } from 'rxjs';
import { RefundsService } from './services/refunds.service';
import { PaymentTransactionEntity } from '../../database/entities/payment-transaction.entity';
import { RefundTransactionEntity } from '../../database/entities/refund-transaction.entity';
import { LedgerService } from '../ledger/ledger.service';
import { LedgerRepositoryPort } from '../ledger/domain/ports/ledger-repository.port';
import { EventEmitter2 } from '@nestjs/event-emitter';

describe('Concurrency & Chaos Simulation Test Suite (Task 5.5)', () => {
  describe('Distributed Idempotency & Concurrency Locks', () => {
    let interceptor: IdempotencyInterceptor;
    let redisMock: Partial<RedisService>;
    let lockHolder: string | null = null;
    let cacheStore: Map<string, string>;

    beforeEach(() => {
      lockHolder = null;
      cacheStore = new Map<string, string>();

      redisMock = {
        acquireLock: jest.fn(async (key: string) => {
          if (lockHolder !== null) {
            return null; // Mutex already held by another in-flight concurrent request
          }
          lockHolder = 'mock-token-uuid';
          return lockHolder;
        }),
        releaseLock: jest.fn(async () => {
          lockHolder = null;
          return true;
        }),
        getCachedResult: jest.fn(async (key: string) => {
          return cacheStore.get(key) || null;
        }),
        setCachedResult: jest.fn(async (key: string, val: string) => {
          cacheStore.set(key, val);
        }),
      };

      interceptor = new IdempotencyInterceptor(redisMock as RedisService);
    });

    it('should execute operation exactly once and block concurrent double-charges with 409 Conflict', async () => {
      let executionCount = 0;
      const handler: CallHandler = {
        handle: () => {
          executionCount++;
          return of({ success: true, transactionReference: 'TX-RACE-01' });
        },
      };

      const mockRequest = {
        method: 'POST',
        headers: { 'idempotency-key': 'race-key-001' },
        body: { amount: 100, currency: 'USD' },
      };
      const mockResponse = {
        setHeader: jest.fn(),
      };
      const context = {
        switchToHttp: () => ({
          getRequest: () => mockRequest,
          getResponse: () => mockResponse,
        }),
      } as unknown as ExecutionContext;

      // 1. First request starts and holds the lock
      const p1 = interceptor.intercept(context, handler).toPromise();

      // 2. Second concurrent request arrives while lock is still held
      let secondRequestError: any = null;
      try {
        await interceptor.intercept(context, handler).toPromise();
      } catch (err) {
        secondRequestError = err;
      }

      await p1;

      expect(secondRequestError).toBeInstanceOf(ConflictException);
      expect(secondRequestError.message).toContain('concurrent transaction');
      expect(executionCount).toBe(1); // Backend handler was ONLY called once!
    });

    it('should replay cached response on subsequent requests with identical key without re-executing', async () => {
      let executionCount = 0;
      const handler: CallHandler = {
        handle: () => {
          executionCount++;
          return of({ status: 'CAPTURED', amount: 50.0 });
        },
      };

      const mockRequest = {
        method: 'POST',
        headers: { 'idempotency-key': 'replay-key-002' },
        body: { amount: 50, currency: 'USD' },
      };
      const mockResponse = {
        setHeader: jest.fn(),
      };
      const context = {
        switchToHttp: () => ({
          getRequest: () => mockRequest,
          getResponse: () => mockResponse,
        }),
      } as unknown as ExecutionContext;

      // First call executes
      const firstRes: any = await interceptor.intercept(context, handler).toPromise();
      expect(firstRes.status).toBe('CAPTURED');
      expect(executionCount).toBe(1);

      // Second call replays from cache
      const secondRes: any = await interceptor.intercept(context, handler).toPromise();
      expect(secondRes.status).toBe('CAPTURED');
      expect(executionCount).toBe(1); // Still 1! Never double charged
      expect(mockResponse.setHeader).toHaveBeenCalledWith('X-Idempotency-Replay', 'true');
    });

    it('should reject idempotency key reuse when request payload parameters differ', async () => {
      const handler: CallHandler = {
        handle: () => of({ status: 'CAPTURED' }),
      };

      const originalRequest = {
        method: 'POST',
        headers: { 'idempotency-key': 'tamper-key-003' },
        body: { amount: 100, currency: 'USD' },
      };
      const tamperedRequest = {
        method: 'POST',
        headers: { 'idempotency-key': 'tamper-key-003' },
        body: { amount: 999, currency: 'EUR' }, // Payload changed!
      };
      const mockResponse = { setHeader: jest.fn() };

      const context1 = {
        switchToHttp: () => ({ getRequest: () => originalRequest, getResponse: () => mockResponse }),
      } as unknown as ExecutionContext;

      const context2 = {
        switchToHttp: () => ({ getRequest: () => tamperedRequest, getResponse: () => mockResponse }),
      } as unknown as ExecutionContext;

      await interceptor.intercept(context1, handler).toPromise();

      let err: any = null;
      try {
        await interceptor.intercept(context2, handler).toPromise();
      } catch (e) {
        err = e;
      }

      expect(err).toBeInstanceOf(UnprocessableEntityException);
      expect(err.message).toContain('different request payload');
    });
  });

  describe('Over-Refund Prevention Concurrency Guard', () => {
    it('should reject refund when total exceeds captured transaction amount', async () => {
      const mockTx: Partial<PaymentTransactionEntity> = {
        id: 'tx-captured-uuid',
        transactionReference: 'TX-REFUND-RACE',
        amount: 100.0,
        currency: 'USD',
        status: 'CAPTURED',
        gatewayCode: 'MOCK',
      };

      const txRepoMock = {
        findOne: jest.fn().mockResolvedValue(mockTx),
        save: jest.fn(),
      } as any;

      // Existing successful refund of $80 already logged
      const existingRefund: Partial<RefundTransactionEntity> = {
        amount: 80.0,
        status: 'SUCCESS',
      };

      const refundRepoMock = {
        find: jest.fn().mockResolvedValue([existingRefund]),
        create: jest.fn(),
        save: jest.fn(),
      } as any;

      const gatewayFactoryMock = {
        getAdapter: jest.fn().mockReturnValue({
          refund: jest.fn().mockResolvedValue({
            success: true,
            status: 'REFUNDED',
            refundReference: 'REF-123',
          }),
        }),
      } as any;

      const refundsService = new RefundsService(
        txRepoMock,
        refundRepoMock,
        gatewayFactoryMock,
      );

      // Attempt refund of $30 (80 + 30 = 110 > 100 balance)
      let refundErr: any = null;
      try {
        await refundsService.processRefund({
          refundReference: 'REF-RACE-001',
          transactionReference: 'TX-REFUND-RACE',
          amount: 30.0,
          reason: 'Customer return',
        });
      } catch (err) {
        refundErr = err;
      }

      expect(refundErr).toBeInstanceOf(UnprocessableEntityException);
      expect(refundErr.message).toContain('Over-refund prevented');
      expect(refundErr.message).toContain('remaining refundable balance (20 USD)');
    });
  });

  describe('Ledger Double-Entry & Atomic Payout Safety', () => {
    it('should prevent overdraft and reject payouts exceeding available balance', async () => {
      let currentBalance = 150.0;
      const ledgerRepoMock: LedgerRepositoryPort = {
        saveJournalEntry: jest.fn(),
        getAccount: jest.fn().mockResolvedValue({
          accountCode: 'MERCHANT_WALLET_01',
          balance: currentBalance,
          availableForPayout: currentBalance,
          currency: 'USD',
        } as any),
        getOrCreateAccount: jest.fn(),
        executeAtomicPayout: jest.fn(async (tenantId, accountCode, amount) => {
          if (currentBalance < amount.amount) {
            throw new Error(`Insufficient available payout balance: Available $${currentBalance}, Requested $${amount.amount}`);
          }
          currentBalance -= amount.amount;
          return {
            payoutId: `PAYOUT-${Date.now()}`,
            remainingBalance: currentBalance,
          };
        }),
      };

      const eventEmitter = new EventEmitter2();
      const ledgerService = new LedgerService(ledgerRepoMock, eventEmitter);

      // 1. First payout of $100 -> succeeds, balance = $50
      const res1 = await ledgerService.executePayout('tenant_1', 'MERCHANT_WALLET_01', 100.0, 'LOCAL_BANK');
      expect(res1.remainingBalance).toBe(50.0);

      // 2. Second payout of $100 -> balance only $50 -> fails
      await expect(
        ledgerService.executePayout('tenant_1', 'MERCHANT_WALLET_01', 100.0, 'LOCAL_BANK'),
      ).rejects.toThrow('Insufficient available payout balance');
    });
  });
});

