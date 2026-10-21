import { UnprocessableEntityException, BadRequestException, NotFoundException } from '@nestjs/common';
import { RefundsService } from './refunds.service';
import { PaymentTransactionEntity } from '../../../database/entities/payment-transaction.entity';
import { RefundTransactionEntity } from '../../../database/entities/refund-transaction.entity';
import { PaymentGatewayFactory } from '../../gateways/factory/payment-gateway.factory';
import { Repository } from 'typeorm';

describe('RefundsService', () => {
  let service: RefundsService;
  let mockTxRepo: jest.Mocked<Partial<Repository<PaymentTransactionEntity>>>;
  let mockRefundRepo: jest.Mocked<Partial<Repository<RefundTransactionEntity>>>;
  let mockGatewayFactory: jest.Mocked<Partial<PaymentGatewayFactory>>;

  beforeEach(() => {
    mockTxRepo = {
      findOne: jest.fn().mockImplementation(({ where }) => {
        if (where.transactionReference === 'TX-CAPTURED-100') {
          return Promise.resolve({
            id: 'tx_100',
            tenantId: 'tenant_1',
            merchantAccountId: 'ma_1',
            transactionReference: 'TX-CAPTURED-100',
            amount: 100.0,
            currency: 'USD',
            gatewayCode: 'STRIPE',
            gatewayTransactionId: 'pi_test_100',
            status: 'CAPTURED',
          } as PaymentTransactionEntity);
        }
        if (where.transactionReference === 'TX-AUTH-200') {
          return Promise.resolve({
            id: 'tx_200',
            tenantId: 'tenant_1',
            merchantAccountId: 'ma_1',
            transactionReference: 'TX-AUTH-200',
            amount: 50.0,
            currency: 'USD',
            status: 'AUTHORIZED',
          } as PaymentTransactionEntity);
        }
        return Promise.resolve(null);
      }),
      save: jest.fn().mockImplementation((entity) => Promise.resolve(entity)),
    };

    mockRefundRepo = {
      find: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockImplementation((dto) => ({
        id: 'ref_record_1',
        ...dto,
        createdAt: new Date(),
      })),
      save: jest.fn().mockImplementation((entity) => Promise.resolve(entity)),
      findOne: jest.fn().mockResolvedValue({
        id: 'ref_record_1',
        refundReference: 'REFUND-001',
        amount: 50.0,
        currency: 'USD',
        status: 'SUCCESS',
        createdAt: new Date(),
        paymentTransaction: {
          id: 'tx_100',
          amount: 100.0,
          transactionReference: 'TX-CAPTURED-100',
          status: 'PARTIALLY_REFUNDED',
        },
      } as any),
    };

    mockGatewayFactory = {
      getAdapter: jest.fn().mockReturnValue({
        refund: jest.fn().mockResolvedValue({
          success: true,
          status: 'SUCCESS',
          gatewayRefundId: 're_stripe_123',
        }),
      }),
    };

    service = new RefundsService(
      mockTxRepo as Repository<PaymentTransactionEntity>,
      mockRefundRepo as Repository<RefundTransactionEntity>,
      mockGatewayFactory as PaymentGatewayFactory,
    );
  });

  it('should process a partial refund and transition status to PARTIALLY_REFUNDED', async () => {
    const res = await service.processRefund({
      transactionReference: 'TX-CAPTURED-100',
      refundReference: 'REFUND-PARTIAL-01',
      amount: 40.0,
      reason: 'Partial return',
    });

    expect(res.refundReference).toBe('REFUND-PARTIAL-01');
    expect(res.amount).toBe(40.0);
    expect(res.newTransactionStatus).toBe('PARTIALLY_REFUNDED');
    expect(res.remainingRefundableBalance).toBe(60.0);
    expect(mockTxRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'PARTIALLY_REFUNDED' }),
    );
  });

  it('should process a full refund and transition status to REFUNDED', async () => {
    const res = await service.processRefund({
      transactionReference: 'TX-CAPTURED-100',
      refundReference: 'REFUND-FULL-01',
      amount: 100.0,
    });

    expect(res.newTransactionStatus).toBe('REFUNDED');
    expect(res.remainingRefundableBalance).toBe(0);
    expect(mockTxRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'REFUNDED' }),
    );
  });

  it('should prevent over-refund if requested amount exceeds remaining capturable balance', async () => {
    // Existing refund of $70
    mockRefundRepo.find = jest.fn().mockResolvedValue([
      { amount: 70.0, status: 'SUCCESS' } as any,
    ]);

    await expect(
      service.processRefund({
        transactionReference: 'TX-CAPTURED-100',
        refundReference: 'REFUND-OVER-01',
        amount: 35.0, // 70 + 35 = 105 > 100
      }),
    ).rejects.toThrow(UnprocessableEntityException);
  });

  it('should reject refund if transaction is not in CAPTURED or PARTIALLY_REFUNDED status', async () => {
    mockTxRepo.findOne = jest.fn().mockResolvedValue({
      id: 'tx_failed',
      transactionReference: 'TX-FAILED',
      status: 'FAILED',
    } as any);

    await expect(
      service.processRefund({
        transactionReference: 'TX-FAILED',
        refundReference: 'REFUND-ERR',
        amount: 10.0,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('should void an AUTHORIZED transaction', async () => {
    const res = await service.voidAuthorization({
      transactionReference: 'TX-AUTH-200',
      reason: 'Cancelled order',
    });

    expect(res.success).toBe(true);
    expect(mockTxRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'VOIDED' }),
    );
  });

  it('should reject voiding an already CAPTURED transaction', async () => {
    await expect(
      service.voidAuthorization({
        transactionReference: 'TX-CAPTURED-100',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('should retrieve refund details by reference', async () => {
    const refund = await service.getRefund('REFUND-001');
    expect(refund.refundReference).toBe('REFUND-001');
    expect(refund.amount).toBe(50.0);
  });
});
