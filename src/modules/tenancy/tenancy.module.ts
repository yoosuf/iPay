import { Module, Global } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TenantEntity } from '../../database/entities/tenant.entity';
import { MerchantAccountEntity } from '../../database/entities/merchant-account.entity';
import { TenancyService } from './tenancy.service';
import { TenancyContextService } from './tenancy-context.service';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([TenantEntity, MerchantAccountEntity])],
  providers: [TenancyService, TenancyContextService],
  exports: [TenancyService, TenancyContextService, TypeOrmModule],
})
export class TenancyModule {}
