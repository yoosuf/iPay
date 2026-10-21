import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TenantEntity } from '../../database/entities/tenant.entity';
import { MerchantAccountEntity } from '../../database/entities/merchant-account.entity';

@Injectable()
export class TenancyService {
  constructor(
    @InjectRepository(TenantEntity)
    private readonly tenantRepo: Repository<TenantEntity>,
    @InjectRepository(MerchantAccountEntity)
    private readonly merchantRepo: Repository<MerchantAccountEntity>,
  ) {}

  async getTenantByCode(code: string): Promise<TenantEntity> {
    const tenant = await this.tenantRepo.findOne({ where: { code, isActive: true } });
    if (!tenant) {
      throw new NotFoundException(`Tenant with code '${code}' not found or inactive`);
    }
    return tenant;
  }

  async getMerchantAccount(tenantId: string, code: string): Promise<MerchantAccountEntity> {
    const account = await this.merchantRepo.findOne({
      where: { tenantId, code, isActive: true },
    });
    if (!account) {
      throw new NotFoundException(`Merchant account '${code}' not found for tenant`);
    }
    return account;
  }
}
