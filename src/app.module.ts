import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { DatabaseModule } from './database/database.module';
import { CommonModule } from './common/common.module';
import { TenancyModule } from './modules/tenancy/tenancy.module';
import { GatewaysModule } from './modules/gateways/gateways.module';
import { RoutingModule } from './modules/routing/routing.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { LedgerModule } from './modules/ledger/ledger.module';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module';
import { DisputesModule } from './modules/disputes/disputes.module';
import { WebhooksModule } from './modules/webhooks/webhooks.module';
import { HealthController } from './health/health.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env'],
    }),
    EventEmitterModule.forRoot({
      wildcard: false,
      delimiter: '.',
      newListener: false,
      removeListener: false,
      maxListeners: 20,
      verboseMemoryLeak: true,
      ignoreErrors: false,
    }),
    DatabaseModule,
    CommonModule,
    TenancyModule,
    GatewaysModule,
    RoutingModule,
    PaymentsModule,
    LedgerModule,
    SubscriptionsModule,
    DisputesModule,
    WebhooksModule,
  ],
  controllers: [HealthController],
  providers: [],
})
export class AppModule {}
