import { GatewayConfigService } from './gateway-config.service';
import { EncryptionService } from '../../../common/crypto/encryption.service';
import { GatewayConfigEntity } from '../../../database/entities/gateway-config.entity';
import { MerchantAccountEntity } from '../../../database/entities/merchant-account.entity';
import { Repository } from 'typeorm';

describe('GatewayConfigService', () => {
  let service: GatewayConfigService;
  let encryptionService: EncryptionService;
  let mockConfigRepo: jest.Mocked<Partial<Repository<GatewayConfigEntity>>>;
  let mockMerchantRepo: jest.Mocked<Partial<Repository<MerchantAccountEntity>>>;

  const mockMerchant: MerchantAccountEntity = {
    id: 'merchant-uuid-001',
    tenantId: 'tenant-uuid-001',
    code: 'MA_GLOBAL_01',
    name: 'Global Merchant',
    businessType: 'GLOBAL',
    defaultCurrency: 'USD',
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    encryptionService = new EncryptionService();

    mockConfigRepo = {
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn().mockImplementation((dto) => dto),
      save: jest.fn().mockImplementation((entity) => Promise.resolve({ id: 'config-uuid-1', ...entity })),
      update: jest.fn().mockResolvedValue({} as any),
    };

    mockMerchantRepo = {
      findOne: jest.fn().mockResolvedValue(mockMerchant),
    };

    service = new GatewayConfigService(
      encryptionService,
      mockConfigRepo as Repository<GatewayConfigEntity>,
      mockMerchantRepo as Repository<MerchantAccountEntity>,
    );
  });

  it('should encrypt and store credentials in the database', async () => {
    const res = await service.upsertConfig({
      merchantAccountCode: 'MA_GLOBAL_01',
      gatewayCode: 'CHECKOUT',
      credentials: { apiKey: 'sk_test_checkout_key_123' },
      publicConfig: { supportedCurrencies: ['USD', 'EUR'] },
    });

    expect(res.gatewayCode).toBe('CHECKOUT');
    expect(res.configuredSecrets).toContain('apiKey');
    expect(mockConfigRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        merchantAccountId: mockMerchant.id,
        gatewayCode: 'CHECKOUT',
        encryptedCredentials: expect.objectContaining({
          ciphertext: expect.any(String),
          iv: expect.any(String),
          authTag: expect.any(String),
        }),
      }),
    );
  });

  it('should retrieve and decrypt credentials from the database', async () => {
    const plainSecrets = { apiKey: 'sk_test_stored_key', merchantId: 'mid_123' };
    const encrypted = encryptionService.encrypt(plainSecrets);

    mockConfigRepo.findOne = jest.fn().mockResolvedValue({
      id: 'cfg-1',
      merchantAccountId: mockMerchant.id,
      gatewayCode: 'CHECKOUT',
      encryptedCredentials: encrypted,
      publicConfig: { environment: 'SANDBOX' },
      environment: 'SANDBOX',
      isEnabled: true,
    });

    const creds = await service.getDecryptedCredentials('MA_GLOBAL_01', 'CHECKOUT');

    expect(creds).toBeDefined();
    expect(creds?.apiKey).toBe('sk_test_stored_key');
    expect(creds?.merchantId).toBe('mid_123');
    expect(creds?.isSandbox).toBe(true);
  });

  it('should return masked public configuration for client SDKs', async () => {
    const plainSecrets = { apiKey: 'sk_secret_123' };
    const encrypted = encryptionService.encrypt(plainSecrets);

    mockConfigRepo.findOne = jest.fn().mockResolvedValue({
      id: 'cfg-2',
      merchantAccountId: mockMerchant.id,
      gatewayCode: 'GOOGLE_PAY',
      encryptedCredentials: encrypted,
      publicConfig: { merchantId: 'gpay_mid_456', merchantName: 'Test Store' },
      environment: 'TEST',
      isEnabled: true,
    });

    const publicConfig = await service.getPublicConfig('MA_GLOBAL_01', 'GOOGLE_PAY');

    expect(publicConfig.merchantId).toBe('gpay_mid_456');
    expect(publicConfig.merchantName).toBe('Test Store');
    expect(publicConfig.apiKey).toBeUndefined(); // Secrets must be stripped!
  });
});
