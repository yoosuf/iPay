import { GatewayConfigsController } from './gateway-configs.controller';
import { GatewayConfigService } from '../services/gateway-config.service';

describe('GatewayConfigsController', () => {
  let controller: GatewayConfigsController;
  let mockService: jest.Mocked<Partial<GatewayConfigService>>;

  beforeEach(() => {
    mockService = {
      upsertConfig: jest.fn().mockResolvedValue({
        id: 'cfg-1',
        merchantAccountCode: 'MA_GLOBAL_01',
        gatewayCode: 'STRIPE',
        environment: 'SANDBOX',
        isEnabled: true,
        publicConfig: { publishableKey: 'pk_test_sample' },
        configuredSecrets: ['apiKey'],
        updatedAt: new Date(),
      }),
      listMerchantConfigs: jest.fn().mockResolvedValue([
        {
          id: 'cfg-1',
          merchantAccountCode: 'MA_GLOBAL_01',
          gatewayCode: 'STRIPE',
          environment: 'SANDBOX',
          isEnabled: true,
          publicConfig: {},
          configuredSecrets: ['apiKey'],
          updatedAt: new Date(),
        },
      ]),
      getPublicConfig: jest.fn().mockResolvedValue({
        merchantId: '12345678901234567890',
        merchantName: 'HS Payment Services',
      }),
      disableConfig: jest.fn().mockResolvedValue(undefined),
    };

    controller = new GatewayConfigsController(mockService as GatewayConfigService);
  });

  it('POST / should upsert configuration and return masked payload', async () => {
    const res = await controller.upsertConfig({
      merchantAccountCode: 'MA_GLOBAL_01',
      gatewayCode: 'STRIPE',
      credentials: { apiKey: 'sk_test_123' },
    });

    expect(res.success).toBe(true);
    expect(res.data.gatewayCode).toBe('STRIPE');
    expect(mockService.upsertConfig).toHaveBeenCalled();
  });

  it('GET /:merchantCode should list merchant configs', async () => {
    const res = await controller.listConfigs('MA_GLOBAL_01');
    expect(res.success).toBe(true);
    expect(res.data).toHaveLength(1);
    expect(mockService.listMerchantConfigs).toHaveBeenCalledWith('MA_GLOBAL_01');
  });

  it('GET /:merchantCode/:gatewayCode/public should return public safe config', async () => {
    const res = await controller.getPublicConfig('MA_GLOBAL_01', 'GOOGLE_PAY');
    expect(res.success).toBe(true);
    expect(res.data.merchantId).toBe('12345678901234567890');
  });

  it('DELETE /:merchantCode/:gatewayCode should disable provider', async () => {
    await controller.disableConfig('MA_GLOBAL_01', 'STRIPE');
    expect(mockService.disableConfig).toHaveBeenCalledWith('MA_GLOBAL_01', 'STRIPE');
  });
});
