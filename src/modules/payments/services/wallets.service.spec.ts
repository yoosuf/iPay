import { WalletsService } from './wallets.service';
import { CascadingOrchestratorService } from '../../routing/cascading-orchestrator.service';
import { BadRequestException } from '@nestjs/common';

describe('WalletsService', () => {
  let service: WalletsService;
  let mockCascadingOrchestrator: jest.Mocked<Partial<CascadingOrchestratorService>>;

  beforeEach(() => {
    mockCascadingOrchestrator = {
      executeCharge: jest.fn().mockResolvedValue({
        success: true,
        status: 'CAPTURED',
        transactionReference: 'TX-WALLET-001',
        amount: 50.0,
        currency: 'USD',
        cardSummary: {
          brand: 'VISA',
          last4: '4242',
          isDigitalWallet: true,
          walletType: 'APPLE_PAY',
        },
        routingSummary: {
          initialGateway: 'STRIPE',
          finalGateway: 'STRIPE',
          cascaded: false,
          cascadeAttemptsCount: 1,
          ruleMatched: 'RULE_DIGITAL_WALLET_APPLE_PAY',
          auditLog: [],
        },
      }),
    };

    service = new WalletsService(mockCascadingOrchestrator as CascadingOrchestratorService);
  });

  describe('Apple Pay Merchant Validation', () => {
    it('should validate Apple Pay merchant and return a valid merchant session', async () => {
      const session = await service.validateApplePayMerchant({
        validationUrl: 'https://apple-pay-gateway.apple.com/paymentservices/startSession',
        displayName: 'Test Store',
        initiativeContext: 'shop.example.com',
      });

      expect(session).toBeDefined();
      expect(session.merchantSessionIdentifier).toMatch(/^SSH_/);
      expect(session.domainName).toBe('shop.example.com');
      expect(session.displayName).toBe('Test Store');
      expect(session.signature).toBeDefined();
      expect(session.expiresAt).toBeGreaterThan(Date.now());
    });

    it('should throw BadRequestException if validationUrl is not a valid URL', async () => {
      await expect(
        service.validateApplePayMerchant({
          validationUrl: 'not-a-valid-url',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('SDK Configurations', () => {
    it('should return Apple Pay SDK client configuration', async () => {
      const config = await service.getApplePayConfig('MA_TEST');
      expect(config.merchantIdentifier).toBeDefined();
      expect(config.supportedNetworks).toEqual(
        expect.arrayContaining(['visa', 'masterCard', 'amex']),
      );
      expect(config.merchantCapabilities).toContain('supports3DS');
    });

    it('should return Google Pay PaymentsClient configuration', async () => {
      const config = await service.getGooglePayConfig('MA_TEST');
      expect(config.apiVersion).toBe(2);
      expect(config.apiVersionMinor).toBe(0);
      expect(config.allowedPaymentMethods).toHaveLength(1);
      expect(config.allowedPaymentMethods[0].type).toBe('CARD');
      expect(config.merchantInfo.merchantName).toBeDefined();
    });
  });

  describe('Digital Wallet Charge', () => {
    it('should execute charge with DIGITAL_WALLET channel and pass wallet details to orchestrator', async () => {
      const result = await service.chargeDigitalWallet({
        merchantAccountCode: 'MA_01',
        amount: 50.0,
        currency: 'USD',
        transactionReference: 'TX-WALLET-001',
        wallet: {
          walletType: 'APPLE_PAY',
          token: 'tok_apple_pay_123',
          dpanLast4: '4242',
          network: 'VISA',
        },
      });

      expect(result.success).toBe(true);
      expect(result.status).toBe('CAPTURED');
      expect(mockCascadingOrchestrator.executeCharge).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'DIGITAL_WALLET',
          transactionReference: 'TX-WALLET-001',
          paymentToken: 'tok_apple_pay_123',
          digitalWallet: expect.objectContaining({
            walletType: 'APPLE_PAY',
            token: 'tok_apple_pay_123',
            dpanLast4: '4242',
            network: 'VISA',
          }),
        }),
      );
    });
  });
});
