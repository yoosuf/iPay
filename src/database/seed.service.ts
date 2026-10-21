import { Injectable, OnApplicationBootstrap, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TenantEntity } from './entities/tenant.entity';
import { MerchantAccountEntity } from './entities/merchant-account.entity';
import { GatewayConfigEntity } from './entities/gateway-config.entity';
import { EncryptionService } from '../common/crypto/encryption.service';

@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    @InjectRepository(TenantEntity)
    private readonly tenantRepo: Repository<TenantEntity>,
    @InjectRepository(MerchantAccountEntity)
    private readonly merchantAccountRepo: Repository<MerchantAccountEntity>,
    @InjectRepository(GatewayConfigEntity)
    private readonly gatewayConfigRepo: Repository<GatewayConfigEntity>,
    private readonly encryptionService: EncryptionService,
  ) {}

  async onApplicationBootstrap() {
    try {
      let tenant = await this.tenantRepo.findOne({ where: { code: 'TENANT_HS_GLOBAL' } });
      if (!tenant) {
        tenant = this.tenantRepo.create({
          code: 'TENANT_HS_GLOBAL',
          name: 'HS Global Primary Tenant',
          isActive: true,
        });
        await this.tenantRepo.save(tenant);
        this.logger.log(`🌱 Seeded default Tenant: ${tenant.code}`);
      }

      const defaultAccounts = [
        { code: 'MA_GLOBAL_01', name: 'Global Omni-Channel Merchant', businessType: 'GLOBAL' },
        { code: 'MA_CREATOR_HUB', name: 'Creator & Fan Platform Account', businessType: 'CREATOR' },
      ];

      for (const acc of defaultAccounts) {
        let account = await this.merchantAccountRepo.findOne({ where: { code: acc.code } });
        if (!account) {
          account = this.merchantAccountRepo.create({
            tenantId: tenant.id,
            code: acc.code,
            name: acc.name,
            businessType: acc.businessType,
            defaultCurrency: 'USD',
            isActive: true,
          });
          await this.merchantAccountRepo.save(account);
          this.logger.log(`🌱 Seeded Merchant Account: ${acc.code}`);
        }

        // Seed DB-level Gateway and Digital Wallet configurations for MA_GLOBAL_01
        if (acc.code === 'MA_GLOBAL_01') {
          await this.seedGatewayConfigs(tenant.id, account.id);
        }
      }
    } catch (err) {
      this.logger.warn(`Seed check skipped or failed: ${(err as Error).message}`);
    }
  }

  private async seedGatewayConfigs(tenantId: string, merchantAccountId: string) {
    const configsToSeed = [
      {
        gatewayCode: 'CHECKOUT',
        credentials: { apiKey: 'sk_test_checkout', merchantId: 'checkout_mid_default' },
        publicConfig: { supportedCurrencies: ['USD', 'EUR', 'GBP'] },
      },
      {
        gatewayCode: 'NUVEI',
        credentials: { merchantId: 'nuvei_merchant_id', merchantSiteId: 'nuvei_site_default' },
        publicConfig: {},
      },
      {
        gatewayCode: 'CCBILL',
        credentials: { clientAccount: 'ccbill_client_acc', clientSubAccount: '0001' },
        publicConfig: {},
      },
      {
        gatewayCode: 'STRIPE',
        credentials: { apiKey: 'sk_test_stripe' },
        publicConfig: { publishableKey: 'pk_test_sample' },
      },
      {
        gatewayCode: 'APPLE_PAY',
        credentials: { cert: '', key: '' },
        publicConfig: {
          merchantIdentifier: 'merchant.com.hs.payments',
          displayName: 'HS Payment Services',
          supportedNetworks: ['visa', 'masterCard', 'amex', 'discover', 'jcb'],
          merchantCapabilities: ['supports3DS', 'supportsCredit', 'supportsDebit'],
          countryCode: 'US',
          currencyCode: 'USD',
        },
      },
      {
        gatewayCode: 'GOOGLE_PAY',
        credentials: {},
        publicConfig: {
          merchantId: '12345678901234567890',
          merchantName: 'HS Payment Services',
          publishableKey: 'pk_test_sample',
          environment: 'TEST',
        },
      },
    ];

    for (const item of configsToSeed) {
      const existing = await this.gatewayConfigRepo.findOne({
        where: { merchantAccountId, gatewayCode: item.gatewayCode },
      });

      if (!existing) {
        const encrypted = this.encryptionService.encrypt(item.credentials);
        const created = this.gatewayConfigRepo.create({
          tenantId,
          merchantAccountId,
          gatewayCode: item.gatewayCode,
          encryptedCredentials: encrypted,
          publicConfig: item.publicConfig,
          environment: 'SANDBOX',
          isEnabled: true,
        });
        await this.gatewayConfigRepo.save(created);
        this.logger.log(`🔒 [DB-Config] Seeded encrypted credentials for gateway [${item.gatewayCode}] in PostgreSQL`);
      }
    }
  }
}
