import { TenantEntity } from '../../../../database/entities/tenant.entity';
import { MerchantAccountAggregate } from '../aggregates/merchant-account.aggregate';

export const TENANCY_REPOSITORY = Symbol('TENANCY_REPOSITORY');

export interface TenancyRepositoryPort {
  getTenantByCode(code: string): Promise<TenantEntity | null>;
  getMerchantAccount(tenantId: string, code: string): Promise<MerchantAccountAggregate | null>;
  saveMerchantAccount(aggregate: MerchantAccountAggregate): Promise<MerchantAccountAggregate>;
}
