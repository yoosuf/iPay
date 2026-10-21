import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { GatewaysModule } from './modules/gateways/gateways.module';
import { RoutingModule } from './modules/routing/routing.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { DatabaseModule } from './database/database.module';
import { CommonModule } from './common/common.module';
import { HealthController } from './health/health.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env'],
    }),
    DatabaseModule,
    CommonModule,
    GatewaysModule,
    RoutingModule,
    PaymentsModule,
  ],
  controllers: [HealthController],
  providers: [],
})
export class AppModule {}
