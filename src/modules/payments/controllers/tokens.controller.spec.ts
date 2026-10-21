import { TokensController } from './tokens.controller';
import { TokensService } from '../services/tokens.service';

describe('TokensController', () => {
  let controller: TokensController;
  let mockService: jest.Mocked<Partial<TokensService>>;

  beforeEach(() => {
    mockService = {
      registerPaymentMethod: jest.fn().mockResolvedValue({
        id: 'tok_uuid_123',
        customerReference: 'cust_01',
        gatewayToken: 'tok_123',
        gatewayCode: 'STRIPE',
        cardBrand: 'VISA',
        maskedPan: '**** **** **** 4242',
        expMonth: '12',
        expYear: '2028',
        isDefault: true,
        createdAt: new Date(),
      }),
      chargeToken: jest.fn().mockResolvedValue({
        success: true,
        status: 'CAPTURED',
        transactionReference: 'TX-TOK-01',
      } as any),
      listCustomerPaymentMethods: jest.fn().mockResolvedValue([
        {
          id: 'tok_uuid_123',
          customerReference: 'cust_01',
          gatewayToken: 'tok_123',
          gatewayCode: 'STRIPE',
          cardBrand: 'VISA',
          maskedPan: '**** **** **** 4242',
          expMonth: '12',
          expYear: '2028',
          isDefault: true,
          createdAt: new Date(),
        },
      ]),
      revokePaymentMethod: jest.fn().mockResolvedValue(undefined),
    };

    controller = new TokensController(mockService as TokensService);
  });

  it('POST /register should register tokenized payment method', async () => {
    const res = await controller.registerToken({
      merchantAccountCode: 'MA_01',
      customerReference: 'cust_01',
      cardDetails: {
        cardNumber: '4242424242424242',
        expMonth: '12',
        expYear: '2028',
      },
    });

    expect(res.success).toBe(true);
    expect(res.data.id).toBe('tok_uuid_123');
    expect(mockService.registerPaymentMethod).toHaveBeenCalled();
  });

  it('POST /sale should charge stored token', async () => {
    const res = await controller.chargeToken(
      {
        merchantAccountCode: 'MA_01',
        transactionReference: 'TX-TOK-01',
        tokenId: 'tok_uuid_123',
        amount: 25.0,
        currency: 'USD',
      },
      'idemp-key-xyz',
    );

    expect(res.success).toBe(true);
    expect(mockService.chargeToken).toHaveBeenCalled();
  });

  it('GET /customer/:customerReference should return saved cards', async () => {
    const res = await controller.listCustomerTokens('cust_01');
    expect(res.success).toBe(true);
    expect(res.data.length).toBe(1);
  });

  it('DELETE /:tokenId should revoke token', async () => {
    const res = await controller.revokeToken('tok_uuid_123');
    expect(res.success).toBe(true);
    expect(res.message).toContain('tok_uuid_123');
  });
});
