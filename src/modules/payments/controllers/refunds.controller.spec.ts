import { RefundsController } from './refunds.controller';
import { RefundsService } from '../services/refunds.service';

describe('RefundsController', () => {
  let controller: RefundsController;
  let mockService: jest.Mocked<Partial<RefundsService>>;

  beforeEach(() => {
    mockService = {
      processRefund: jest.fn().mockResolvedValue({
        refundReference: 'REFUND-001',
        transactionReference: 'TX-100',
        amount: 25.0,
        currency: 'USD',
        status: 'SUCCESS',
        gatewayRefundId: 're_123',
        newTransactionStatus: 'PARTIALLY_REFUNDED',
        remainingRefundableBalance: 75.0,
        createdAt: new Date(),
      }),
      getRefund: jest.fn().mockResolvedValue({
        refundReference: 'REFUND-001',
        transactionReference: 'TX-100',
        amount: 25.0,
        currency: 'USD',
        status: 'SUCCESS',
        gatewayRefundId: 're_123',
        newTransactionStatus: 'PARTIALLY_REFUNDED',
        remainingRefundableBalance: 75.0,
        createdAt: new Date(),
      }),
      voidAuthorization: jest.fn().mockResolvedValue({
        success: true,
        message: 'Transaction TX-200 authorization successfully voided',
      }),
    };

    controller = new RefundsController(mockService as RefundsService);
  });

  it('POST /refunds should process refund with idempotency key', async () => {
    const res = await controller.createRefund(
      {
        transactionReference: 'TX-100',
        refundReference: 'REFUND-001',
        amount: 25.0,
      },
      'idemp-refund-key',
    );

    expect(res.success).toBe(true);
    expect(res.data.refundReference).toBe('REFUND-001');
    expect(mockService.processRefund).toHaveBeenCalledWith(
      expect.objectContaining({ refundReference: 'REFUND-001' }),
      'idemp-refund-key',
    );
  });

  it('GET /refunds/:refundReference should fetch refund details', async () => {
    const res = await controller.getRefund('REFUND-001');
    expect(res.success).toBe(true);
    expect(res.data.amount).toBe(25.0);
  });

  it('POST /void should void pre-authorized transaction', async () => {
    const res = await controller.voidAuthorization(
      {
        transactionReference: 'TX-200',
        reason: 'Order cancelled',
      },
      'idemp-void-key',
    );

    expect(res.success).toBe(true);
    expect(mockService.voidAuthorization).toHaveBeenCalledWith(
      expect.objectContaining({ transactionReference: 'TX-200' }),
      'idemp-void-key',
    );
  });
});
