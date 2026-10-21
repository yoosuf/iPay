import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PaymentGatewayFactory } from './factory/payment-gateway.factory';
import { MockGatewayAdapter } from './adapters/mock/mock-gateway.adapter';
import {
  StripeGatewayAdapter,
  PayPalGatewayAdapter,
  CheckoutGatewayAdapter,
  NuveiGatewayAdapter,
  CCBillGatewayAdapter,
  PixGatewayAdapter,
  CryptoGatewayAdapter,
} from './adapters/global/global-adapters';
import { TillGatewayAdapter } from './adapters/till/till-gateway.adapter';
import { GatewayConfigEntity } from '../../database/entities/gateway-config.entity';
import { MerchantAccountEntity } from '../../database/entities/merchant-account.entity';
import { EncryptionService } from '../../common/crypto/encryption.service';
import { GatewayConfigService } from './services/gateway-config.service';
import { GatewayConfigsController } from './controllers/gateway-configs.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([GatewayConfigEntity, MerchantAccountEntity]),
  ],
  controllers: [GatewayConfigsController],
  providers: [
    EncryptionService,
    GatewayConfigService,
    MockGatewayAdapter,
    TillGatewayAdapter,
    StripeGatewayAdapter,
    PayPalGatewayAdapter,
    CheckoutGatewayAdapter,
    NuveiGatewayAdapter,
    CCBillGatewayAdapter,
    PixGatewayAdapter,
    CryptoGatewayAdapter,
    PaymentGatewayFactory,
  ],
  exports: [
    PaymentGatewayFactory,
    GatewayConfigService,
    EncryptionService,
    TillGatewayAdapter,
  ],
})
export class GatewaysModule {}
