import { Module } from '@nestjs/common';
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

@Module({
  providers: [
    MockGatewayAdapter,
    StripeGatewayAdapter,
    PayPalGatewayAdapter,
    CheckoutGatewayAdapter,
    NuveiGatewayAdapter,
    CCBillGatewayAdapter,
    PixGatewayAdapter,
    CryptoGatewayAdapter,
    PaymentGatewayFactory,
  ],
  exports: [PaymentGatewayFactory],
})
export class GatewaysModule {}
