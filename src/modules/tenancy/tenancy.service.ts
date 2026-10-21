import { Injectable, NotFoundException, Inject } from '@nestjs/common';
import { TENANCY_REPOSITORY, TenancyRepositoryPort } from './domain/ports/tenancy-repository.port';
import { TenantEntity } from '../../database/entities/tenant.entity';
import { MerchantAccountAggregate } from './domain/aggregates/merchant-account.aggregate';

@Injectable()
export class TenancyService {
  constructor(
    @Inject(TENANCY_REPOSITORY)
    private readonly tenancyRepo: TenancyRepositoryPort,
  ) {}

  async getTenantByCode(code: string): Promise<TenantEntity> {
    const tenant = await this.tenancyRepo.getTenantByCode(code);
    if (!tenant) {
      throw new NotFoundException(`Tenant with code '${code}' not found or inactive`);
    }
    return tenant;
  }

  async getMerchantAccount(tenantId: string, code: string): Promise<MerchantAccountAggregate> {
    const account = await this.tenancyRepo.getMerchantAccount(tenantId, code);
    if (!account) {
      throw new NotFoundException(`Merchant account '${code}' not found for tenant`);
    }
    return account;
  }
}
