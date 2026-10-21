import { WalletsController } from './wallets.controller';
import { WalletsService } from '../services/wallets.service';

describe('WalletsController', () => {
  let controller: WalletsController;
  let mockWalletsService: jest.Mocked<Partial<WalletsService>>;

  beforeEach(() => {
    mockWalletsService = {
      validateApplePayMerchant: jest.fn().mockResolvedValue({
        epoch: 1729500000000,
        expiresAt: 1729503600000,
        merchantSessionIdentifier: 'SSH_12345',
        nonce: 'nonce_abc',
        merchantIdentifier: 'merchant.com.hs.payments',
        domainName: 'checkout.example.com',
        displayName: 'HS Payments',
        signature: 'sig_mock',
      }),
      getApplePayConfig: jest.fn().mockReturnValue({
        merchantIdentifier: 'merchant.com.hs.payments',
        supportedNetworks: ['visa', 'masterCard'],
        merchantCapabilities: ['supports3DS'],
        countryCode: 'US',
        currencyCode: 'USD',
      }),
      getGooglePayConfig: jest.fn().mockReturnValue({
        apiVersion: 2,
        apiVersionMinor: 0,
        environment: 'TEST',
        allowedPaymentMethods: [],
        merchantInfo: { merchantName: 'HS Payments' },
      }),
      chargeDigitalWallet: jest.fn().mockResolvedValue({
        success: true,
        status: 'CAPTURED',
        transactionReference: 'TX-GPay-01',
        amount: 25.0,
        currency: 'USD',
        routingSummary: {
          initialGateway: 'STRIPE',
          finalGateway: 'STRIPE',
          cascaded: false,
          cascadeAttemptsCount: 1,
          ruleMatched: 'RULE_DIGITAL_WALLET_GOOGLE_PAY',
          auditLog: [],
        },
      } as any),
    };

    controller = new WalletsController(mockWalletsService as WalletsService);
  });

  it('POST /apple-pay/validate-merchant should call service and return wrapped session', async () => {
    const res = await controller.validateApplePayMerchant({
      validationUrl: 'https://apple-pay-gateway.apple.com/startSession',
      displayName: 'HS Payments',
    });

    expect(res.success).toBe(true);
    expect(res.data.merchantSessionIdentifier).toBe('SSH_12345');
    expect(mockWalletsService.validateApplePayMerchant).toHaveBeenCalled();
  });

  it('GET /apple-pay/config should return config', async () => {
    const res = await controller.getApplePayConfig('MA_01');
    expect(res.success).toBe(true);
    expect(res.data.merchantIdentifier).toBe('merchant.com.hs.payments');
  });

  it('GET /google-pay/config should return config', async () => {
    const res = await controller.getGooglePayConfig('MA_01');
    expect(res.success).toBe(true);
    expect(res.data.apiVersion).toBe(2);
  });

  it('POST /charge should process wallet charge with idempotency key', async () => {
    const res = await controller.chargeWallet(
      {
        merchantAccountCode: 'MA_01',
        amount: 25.0,
        currency: 'USD',
        transactionReference: 'TX-GPay-01',
        wallet: {
          walletType: 'GOOGLE_PAY',
          token: 'gpay_token_xyz',
        },
      },
      'idemp-key-123',
    );

    expect(res.success).toBe(true);
    expect(mockWalletsService.chargeDigitalWallet).toHaveBeenCalledWith(
      expect.objectContaining({
        transactionReference: 'TX-GPay-01',
      }),
      'idemp-key-123',
    );
  });
});
