import { Module, Global } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TenantEntity } from '../../database/entities/tenant.entity';
import { MerchantAccountEntity } from '../../database/entities/merchant-account.entity';
import { TenancyService } from './tenancy.service';
import { TenancyContextService } from './tenancy-context.service';
import { TENANCY_REPOSITORY } from './domain/ports/tenancy-repository.port';
import { TypeormTenancyRepository } from './infrastructure/typeorm-tenancy.repository';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([TenantEntity, MerchantAccountEntity])],
  providers: [
    TenancyService,
    TenancyContextService,
    {
      provide: TENANCY_REPOSITORY,
      useClass: TypeormTenancyRepository,
    },
  ],
  exports: [TenancyService, TenancyContextService, TENANCY_REPOSITORY, TypeOrmModule],
})
export class TenancyModule {}
