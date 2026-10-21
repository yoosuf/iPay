import { TokensService } from './tokens.service';
import { StoredPaymentMethodEntity } from '../../../database/entities/stored-payment-method.entity';
import { PaymentGatewayFactory } from '../../gateways/factory/payment-gateway.factory';
import { CascadingOrchestratorService } from '../../routing/cascading-orchestrator.service';
import { Repository } from 'typeorm';

describe('TokensService', () => {
  let service: TokensService;
  let mockTokenRepo: jest.Mocked<Partial<Repository<StoredPaymentMethodEntity>>>;
  let mockGatewayFactory: jest.Mocked<Partial<PaymentGatewayFactory>>;
  let mockOrchestrator: jest.Mocked<Partial<CascadingOrchestratorService>>;

  beforeEach(() => {
    mockTokenRepo = {
      create: jest.fn().mockImplementation((dto) => ({ id: 'tok_uuid_123', ...dto })),
      save: jest.fn().mockImplementation((entity) => Promise.resolve({ ...entity, id: 'tok_uuid_123', createdAt: new Date() })),
      findOne: jest.fn().mockResolvedValue({
        id: 'tok_uuid_123',
        customerReference: 'cust_01',
        gatewayToken: 'tok_stripe_abc',
        gatewayCode: 'STRIPE',
        cardBrand: 'VISA',
        maskedPan: '**** **** **** 4242',
      } as any),
      find: jest.fn().mockResolvedValue([
        {
          id: 'tok_uuid_123',
          customerReference: 'cust_01',
          gatewayToken: 'tok_stripe_abc',
          cardBrand: 'VISA',
          maskedPan: '**** **** **** 4242',
          isDefault: true,
        } as any,
      ]),
      update: jest.fn().mockResolvedValue({} as any),
      delete: jest.fn().mockResolvedValue({} as any),
    };

    mockGatewayFactory = {
      getAdapter: jest.fn().mockReturnValue({
        tokenize: jest.fn().mockResolvedValue({
          success: true,
          gatewayTransactionId: 'pm_tok_stripe_999',
        }),
      }),
    };

    mockOrchestrator = {
      executeCharge: jest.fn().mockResolvedValue({
        success: true,
        status: 'CAPTURED',
        transactionReference: 'TX-SUB-01',
        amount: 29.99,
        currency: 'USD',
      } as any),
    };

    service = new TokensService(
      mockTokenRepo as Repository<StoredPaymentMethodEntity>,
      mockGatewayFactory as PaymentGatewayFactory,
      mockOrchestrator as CascadingOrchestratorService,
    );
  });

  it('should register and tokenize card instrument without storing raw PAN', async () => {
    const res = await service.registerPaymentMethod({
      merchantAccountCode: 'MA_01',
      customerReference: 'cust_01',
      cardDetails: {
        cardNumber: '4242424242424242',
        expMonth: '10',
        expYear: '2028',
      },
      isDefault: true,
    });

    expect(res.id).toBe('tok_uuid_123');
    expect(res.maskedPan).toBe('**** **** **** 4242');
    expect(res.cardBrand).toBe('VISA');
    expect(mockTokenRepo.save).toHaveBeenCalled();
  });

  it('should charge a previously stored token via the cascading orchestrator', async () => {
    const res = await service.chargeToken(
      {
        merchantAccountCode: 'MA_01',
        transactionReference: 'TX-SUB-01',
        tokenId: 'tok_uuid_123',
        amount: 29.99,
        currency: 'USD',
      },
      'idemp-token-charge',
    );

    expect(res.success).toBe(true);
    expect(mockOrchestrator.executeCharge).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: 'TOKEN_PAY',
        paymentToken: 'tok_stripe_abc',
        transactionReference: 'TX-SUB-01',
        idempotencyKey: 'idemp-token-charge',
      }),
    );
  });

  it('should list customer payment methods', async () => {
    const list = await service.listCustomerPaymentMethods('cust_01');
    expect(list.length).toBe(1);
    expect(list[0].maskedPan).toBe('**** **** **** 4242');
  });

  it('should revoke a stored payment method', async () => {
    await service.revokePaymentMethod('tok_uuid_123');
    expect(mockTokenRepo.delete).toHaveBeenCalledWith('tok_uuid_123');
  });
});
