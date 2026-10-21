import { Module } from '@nestjs/common';
import { ChargesController } from './controllers/charges.controller';
import { RoutingModule } from '../routing/routing.module';
import { GatewaysModule } from '../gateways/gateways.module';

@Module({
  imports: [RoutingModule, GatewaysModule],
  controllers: [ChargesController],
  providers: [],
  exports: [],
})
export class PaymentsModule {}
