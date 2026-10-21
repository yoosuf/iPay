import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { LoggerModule } from 'nestjs-pino';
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
import { MetricsModule } from './modules/metrics/metrics.module';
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
    MetricsModule,
    LoggerModule.forRoot({
      pinoHttp: {
        redact: {
          paths: [
            'req.headers.authorization',
            'req.headers["x-api-key"]',
            'req.body.cardNumber',
            'req.body.pan',
            'req.body.cvv',
            'req.body.cardDetails.cardNumber',
            'req.body.cardDetails.cvv',
            'req.body.digitalWallet.paymentToken',
            'req.body.paymentToken',
            'req.body.apiKey',
            'req.body.password',
            'req.body.secret',
            'req.body.client_secret',
            'res.headers["set-cookie"]',
          ],
          censor: '[REDACTED]',
        },
        level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
      },
    }),
  ],
  controllers: [HealthController],
  providers: [],
})
export class AppModule {}
