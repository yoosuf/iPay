import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { TenantEntity } from './entities/tenant.entity';
import { MerchantAccountEntity } from './entities/merchant-account.entity';
import { PaymentTransactionEntity } from './entities/payment-transaction.entity';
import { CascadeAttemptEntity } from './entities/cascade-attempt.entity';
import { LedgerAccountEntity } from '../modules/ledger/entities/ledger-account.entity';
import { LedgerEntryEntity } from '../modules/ledger/entities/ledger-entry.entity';
import { SubscriptionEntity } from '../modules/subscriptions/entities/subscription.entity';
import { DisputeEntity } from '../modules/disputes/entities/dispute.entity';
import { GatewayConfigEntity } from './entities/gateway-config.entity';
import { StoredPaymentMethodEntity } from './entities/stored-payment-method.entity';
import { RefundTransactionEntity } from './entities/refund-transaction.entity';
import { SeedService } from './seed.service';

import { EncryptionService } from '../common/crypto/encryption.service';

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
          GatewayConfigEntity,
          StoredPaymentMethodEntity,
          RefundTransactionEntity,
          LedgerAccountEntity,
          LedgerEntryEntity,
          SubscriptionEntity,
          DisputeEntity,
        ],
        synchronize: true, // Auto-schema sync in development / container
        logging: false,
        extra: {
          max: Number(config.get<number>('DB_POOL_MAX', 50)),
          min: Number(config.get<number>('DB_POOL_MIN', 10)),
          connectionTimeoutMillis: 5000,
          idleTimeoutMillis: 30000,
        },
      }),
    }),
    TypeOrmModule.forFeature([
      TenantEntity,
      MerchantAccountEntity,
      PaymentTransactionEntity,
      CascadeAttemptEntity,
      GatewayConfigEntity,
      StoredPaymentMethodEntity,
      RefundTransactionEntity,
      LedgerAccountEntity,
      LedgerEntryEntity,
      SubscriptionEntity,
      DisputeEntity,
    ]),
  ],
  providers: [SeedService, EncryptionService],
  exports: [TypeOrmModule, EncryptionService],
})
export class DatabaseModule {}
