import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TenancyRepositoryPort } from '../domain/ports/tenancy-repository.port';
import { MerchantAccountAggregate, BusinessType } from '../domain/aggregates/merchant-account.aggregate';
import { TenantEntity } from '../../../database/entities/tenant.entity';
import { MerchantAccountEntity } from '../../../database/entities/merchant-account.entity';

@Injectable()
export class TypeormTenancyRepository implements TenancyRepositoryPort {
  constructor(
    @InjectRepository(TenantEntity)
    private readonly tenantRepo: Repository<TenantEntity>,
    @InjectRepository(MerchantAccountEntity)
    private readonly merchantRepo: Repository<MerchantAccountEntity>,
  ) {}

  async getTenantByCode(code: string): Promise<TenantEntity | null> {
    return this.tenantRepo.findOne({ where: { code, isActive: true } });
  }

  async getMerchantAccount(tenantId: string, code: string): Promise<MerchantAccountAggregate | null> {
    const entity = await this.merchantRepo.findOne({
      where: { tenantId, code, isActive: true },
    });
    return entity ? this.toAggregate(entity) : null;
  }

  async saveMerchantAccount(aggregate: MerchantAccountAggregate): Promise<MerchantAccountAggregate> {
    let entity = await this.merchantRepo.findOne({ where: { id: aggregate.id } });
    if (!entity) {
      entity = this.merchantRepo.create({
        id: aggregate.id,
        tenantId: aggregate.tenantId,
        code: aggregate.code,
        name: aggregate.name,
        businessType: aggregate.businessType,
        defaultCurrency: aggregate.defaultCurrency,
        isActive: aggregate.isActive,
      });
    } else {
      entity.name = aggregate.name;
      entity.defaultCurrency = aggregate.defaultCurrency;
      entity.isActive = aggregate.isActive;
    }

    const saved = await this.merchantRepo.save(entity);
    return this.toAggregate(saved);
  }

  private toAggregate(entity: MerchantAccountEntity): MerchantAccountAggregate {
    return new MerchantAccountAggregate(
      entity.id,
      entity.tenantId,
      entity.code,
      entity.businessType as BusinessType,
      entity.name,
      entity.defaultCurrency,
      entity.isActive,
      entity.createdAt,
    );
  }
}
