import { Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GatewayConfigEntity } from '../../../database/entities/gateway-config.entity';
import { MerchantAccountEntity } from '../../../database/entities/merchant-account.entity';
import { EncryptionService } from '../../../common/crypto/encryption.service';
import {
  UpsertGatewayConfigDto,
  MaskedGatewayConfigResponseDto,
} from '../dto/gateway-config.dto';
import { GatewayCredentials } from '../interfaces/payment-gateway-adapter.interface';

@Injectable()
export class GatewayConfigService {
  private readonly logger = new Logger(GatewayConfigService.name);
  private readonly memoryCache = new Map<string, { data: Record<string, any>; expiresAt: number }>();
  private readonly CACHE_TTL_MS = 60 * 1000; // 1 minute in-memory cache

  constructor(
    private readonly encryptionService: EncryptionService,
    @Optional()
    @InjectRepository(GatewayConfigEntity)
    private readonly configRepo?: Repository<GatewayConfigEntity>,
    @Optional()
    @InjectRepository(MerchantAccountEntity)
    private readonly merchantRepo?: Repository<MerchantAccountEntity>,
  ) {}

  /**
   * Encrypts and saves or updates provider credentials and settings at DB level.
   */
  async upsertConfig(dto: UpsertGatewayConfigDto): Promise<MaskedGatewayConfigResponseDto> {
    const gatewayCode = dto.gatewayCode.toUpperCase();
    const env = dto.environment || 'SANDBOX';

    let merchant: MerchantAccountEntity | null = null;
    if (this.merchantRepo) {
      merchant = await this.merchantRepo.findOne({ where: { code: dto.merchantAccountCode } });
    }

    const merchantAccountId = merchant ? merchant.id : '00000000-0000-0000-0000-000000000002';
    const tenantId = merchant ? merchant.tenantId : '00000000-0000-0000-0000-000000000001';

    // Encrypt sensitive secrets using AES-256-GCM
    const encrypted = this.encryptionService.encrypt(dto.credentials);

    let config: GatewayConfigEntity | null = null;
    if (this.configRepo) {
      config = await this.configRepo.findOne({
        where: {
          merchantAccountId,
          gatewayCode,
          environment: env,
        },
      });

      if (!config) {
        config = this.configRepo.create({
          tenantId,
          merchantAccountId,
          gatewayCode,
          encryptedCredentials: encrypted,
          publicConfig: dto.publicConfig || {},
          environment: env,
          isEnabled: dto.isEnabled ?? true,
        });
      } else {
        config.encryptedCredentials = encrypted;
        config.publicConfig = { ...config.publicConfig, ...(dto.publicConfig || {}) };
        if (dto.isEnabled !== undefined) config.isEnabled = dto.isEnabled;
      }

      await this.configRepo.save(config);
    }

    // Invalidate & refresh cache
    const cacheKey = `${dto.merchantAccountCode}:${gatewayCode}`;
    this.memoryCache.delete(cacheKey);

    this.logger.log(`🔒 [GatewayConfig] Encrypted and saved credentials in DB for [${dto.merchantAccountCode}] -> [${gatewayCode}] (${env})`);

    return {
      id: config?.id || 'mock-id',
      merchantAccountCode: dto.merchantAccountCode,
      gatewayCode,
      environment: env,
      isEnabled: config?.isEnabled ?? true,
      publicConfig: dto.publicConfig || {},
      configuredSecrets: Object.keys(dto.credentials),
      updatedAt: config?.updatedAt || new Date(),
    };
  }

  /**
   * Retrieves and decrypts gateway credentials from database for transaction execution.
   */
  async getDecryptedCredentials(
    merchantAccountCode: string,
    gatewayCode: string,
  ): Promise<GatewayCredentials | null> {
    const code = gatewayCode.toUpperCase();
    const cacheKey = `${merchantAccountCode}:${code}`;

    // 1. Check in-memory cache
    const cached = this.memoryCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data as GatewayCredentials;
    }

    let credentials: Record<string, any> | null = null;

    // 2. Fetch from DB if repository is available
    if (this.configRepo && this.merchantRepo) {
      const merchant = await this.merchantRepo.findOne({ where: { code: merchantAccountCode } });
      if (merchant) {
        const config = await this.configRepo.findOne({
          where: {
            merchantAccountId: merchant.id,
            gatewayCode: code,
            isEnabled: true,
          },
        });

        if (config && config.encryptedCredentials) {
          try {
            const decrypted = this.encryptionService.decrypt<Record<string, any>>(
              config.encryptedCredentials,
            );
            credentials = {
              ...decrypted,
              ...config.publicConfig,
              isSandbox: config.environment === 'SANDBOX',
            };
          } catch (err: any) {
            this.logger.error(`Failed to decrypt credentials for ${merchantAccountCode}:${code} - ${err.message}`);
          }
        }
      }
    }

    // 3. Backward-compatible fallback to environment variables if not yet configured in DB
    if (!credentials) {
      credentials = this.resolveEnvFallback(code);
    }

    if (credentials) {
      this.memoryCache.set(cacheKey, {
        data: credentials,
        expiresAt: Date.now() + this.CACHE_TTL_MS,
      });
    }

    return credentials as GatewayCredentials | null;
  }

  /**
   * Retrieves public safe configuration for frontend SDKs (e.g. Google Pay, Apple Pay).
   */
  async getPublicConfig(
    merchantAccountCode: string,
    gatewayCode: string,
  ): Promise<Record<string, any>> {
    const creds = await this.getDecryptedCredentials(merchantAccountCode, gatewayCode);
    if (!creds) {
      return {};
    }

    // Mask secret keys, return public metadata only
    const { apiKey, apiSecret, cert, key, webhookSecret, ...publicValues } = creds as any;
    return publicValues;
  }

  /**
   * Lists all configured gateways for a merchant with secrets masked.
   */
  async listMerchantConfigs(merchantAccountCode: string): Promise<MaskedGatewayConfigResponseDto[]> {
    if (!this.configRepo || !this.merchantRepo) {
      return [];
    }

    const merchant = await this.merchantRepo.findOne({ where: { code: merchantAccountCode } });
    if (!merchant) {
      throw new NotFoundException(`Merchant account '${merchantAccountCode}' not found`);
    }

    const configs = await this.configRepo.find({
      where: { merchantAccountId: merchant.id },
    });

    return configs.map((cfg) => {
      let configuredKeys: string[] = [];
      try {
        const decrypted = this.encryptionService.decrypt(cfg.encryptedCredentials);
        configuredKeys = Object.keys(decrypted || {});
      } catch {
        configuredKeys = ['encrypted_payload'];
      }

      return {
        id: cfg.id,
        merchantAccountCode,
        gatewayCode: cfg.gatewayCode,
        environment: cfg.environment,
        isEnabled: cfg.isEnabled,
        publicConfig: cfg.publicConfig,
        configuredSecrets: configuredKeys,
        updatedAt: cfg.updatedAt,
      };
    });
  }

  /**
   * Delete or disable a gateway configuration.
   */
  async disableConfig(merchantAccountCode: string, gatewayCode: string): Promise<void> {
    if (!this.configRepo || !this.merchantRepo) return;
    const merchant = await this.merchantRepo.findOne({ where: { code: merchantAccountCode } });
    if (!merchant) return;

    await this.configRepo.update(
      { merchantAccountId: merchant.id, gatewayCode: gatewayCode.toUpperCase() },
      { isEnabled: false },
    );

    this.memoryCache.delete(`${merchantAccountCode}:${gatewayCode.toUpperCase()}`);
  }

  private resolveEnvFallback(gatewayCode: string): Record<string, any> | null {
    switch (gatewayCode) {
      case 'CHECKOUT':
        return {
          apiKey: process.env.CHECKOUT_API_KEY || 'sk_test_checkout',
          merchantId: process.env.CHECKOUT_MERCHANT_ID || 'checkout_mid_default',
        };
      case 'NUVEI':
        return {
          merchantId: process.env.NUVEI_MERCHANT_ID || 'nuvei_merchant_id',
          merchantSiteId: 'nuvei_site_default',
        };
      case 'CCBILL':
        return {
          merchantId: process.env.CCBILL_CLIENT_ACCOUNT || 'ccbill_client_acc',
          clientSubAccount: '0001',
        };
      case 'STRIPE':
        return {
          apiKey: process.env.STRIPE_API_KEY || 'sk_test_stripe',
          publishableKey: process.env.STRIPE_PUBLISHABLE_KEY || 'pk_test_sample',
        };
      case 'APPLE_PAY':
        return {
          merchantIdentifier: process.env.APPLE_PAY_MERCHANT_ID || 'merchant.com.hs.payments',
          cert: process.env.APPLE_PAY_MERCHANT_CERT,
          key: process.env.APPLE_PAY_MERCHANT_KEY,
          displayName: process.env.MERCHANT_DISPLAY_NAME || 'HS Payment Services',
        };
      case 'GOOGLE_PAY':
        return {
          merchantId: process.env.GOOGLE_PAY_MERCHANT_ID || '12345678901234567890',
          merchantName: process.env.MERCHANT_DISPLAY_NAME || 'HS Payment Services',
          publishableKey: process.env.STRIPE_PUBLISHABLE_KEY || 'pk_test_sample',
        };
      default:
        return null;
    }
  }
}
