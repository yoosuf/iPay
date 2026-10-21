import { Injectable, BadRequestException } from '@nestjs/common';
import { IPaymentGatewayAdapter } from '../interfaces/payment-gateway-adapter.interface';
import { MockGatewayAdapter } from '../adapters/mock/mock-gateway.adapter';
import {
  CheckoutGatewayAdapter,
  NuveiGatewayAdapter,
  CCBillGatewayAdapter,
  PixGatewayAdapter,
  CryptoGatewayAdapter,
} from '../adapters/global/global-adapters';

@Injectable()
export class PaymentGatewayFactory {
  private readonly adapters = new Map<string, IPaymentGatewayAdapter>();

  constructor(
    mockAdapter: MockGatewayAdapter,
    checkoutAdapter: CheckoutGatewayAdapter,
    nuveiAdapter: NuveiGatewayAdapter,
    ccbillAdapter: CCBillGatewayAdapter,
    pixAdapter: PixGatewayAdapter,
    cryptoAdapter: CryptoGatewayAdapter,
  ) {
    this.register(mockAdapter);
    this.register(checkoutAdapter);
    this.register(nuveiAdapter);
    this.register(ccbillAdapter);
    this.register(pixAdapter);
    this.register(cryptoAdapter);
  }

  private register(adapter: IPaymentGatewayAdapter): void {
    this.adapters.set(adapter.gatewayCode.toUpperCase(), adapter);
  }

  getAdapter(gatewayCode: string): IPaymentGatewayAdapter {
    const adapter = this.adapters.get(gatewayCode.toUpperCase());
    if (!adapter) {
      throw new BadRequestException(`Payment gateway '${gatewayCode}' is not supported or configured.`);
    }
    return adapter;
  }

  hasAdapter(gatewayCode: string): boolean {
    return this.adapters.has(gatewayCode.toUpperCase());
  }
}
