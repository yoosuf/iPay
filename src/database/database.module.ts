import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { TenantEntity } from './entities/tenant.entity';
import { MerchantAccountEntity } from './entities/merchant-account.entity';
import { PaymentTransactionEntity } from './entities/payment-transaction.entity';
import { CascadeAttemptEntity } from './entities/cascade-attempt.entity';
import { SeedService } from './seed.service';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get<string>('DB_HOST', 'localhost'),
        port: config.get<number>('DB_PORT', 5432),
        username: config.get<string>('DB_USERNAME', 'hs_user'),
        password: config.get<string>('DB_PASSWORD', 'hs_password_secure'),
        database: config.get<string>('DB_DATABASE', 'hs_payment_db'),
        entities: [
          TenantEntity,
          MerchantAccountEntity,
          PaymentTransactionEntity,
          CascadeAttemptEntity,
        ],
        synchronize: true, // Auto-schema sync in development / container
        logging: false,
      }),
    }),
    TypeOrmModule.forFeature([
      TenantEntity,
      MerchantAccountEntity,
      PaymentTransactionEntity,
      CascadeAttemptEntity,
    ]),
  ],
  providers: [SeedService],
  exports: [TypeOrmModule],
})
export class DatabaseModule {}
