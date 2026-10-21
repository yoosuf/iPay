import { Injectable, OnApplicationBootstrap, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TenantEntity } from './entities/tenant.entity';
import { MerchantAccountEntity } from './entities/merchant-account.entity';

@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    @InjectRepository(TenantEntity)
    private readonly tenantRepo: Repository<TenantEntity>,
    @InjectRepository(MerchantAccountEntity)
    private readonly merchantAccountRepo: Repository<MerchantAccountEntity>,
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
        const existing = await this.merchantAccountRepo.findOne({ where: { code: acc.code } });
        if (!existing) {
          const created = this.merchantAccountRepo.create({
            tenantId: tenant.id,
            code: acc.code,
            name: acc.name,
            businessType: acc.businessType,
            defaultCurrency: 'USD',
            isActive: true,
          });
          await this.merchantAccountRepo.save(created);
          this.logger.log(`🌱 Seeded Merchant Account: ${acc.code}`);
        }
      }
    } catch (err) {
      this.logger.warn(`Seed check skipped or failed: ${(err as Error).message}`);
    }
  }
}
