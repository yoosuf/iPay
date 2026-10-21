import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import {
  IPaymentGatewayAdapter,
  GatewayCode,
} from '../interfaces/payment-gateway-adapter.interface';
import { MockGatewayAdapter } from '../adapters/mock/mock-gateway.adapter';
import {
  StripeGatewayAdapter,
  PayPalGatewayAdapter,
  CheckoutGatewayAdapter,
  NuveiGatewayAdapter,
  CCBillGatewayAdapter,
  PixGatewayAdapter,
  CryptoGatewayAdapter,
  DynamicConfigurableGatewayAdapter,
} from '../adapters/global/global-adapters';
import { TillGatewayAdapter } from '../adapters/till/till-gateway.adapter';

@Injectable()
export class PaymentGatewayFactory {
  private readonly logger = new Logger(PaymentGatewayFactory.name);
  private readonly adapters = new Map<string, IPaymentGatewayAdapter>();

  constructor(
    mockAdapter: MockGatewayAdapter,
    stripeAdapter: StripeGatewayAdapter,
    paypalAdapter: PayPalGatewayAdapter,
    checkoutAdapter: CheckoutGatewayAdapter,
    nuveiAdapter: NuveiGatewayAdapter,
    ccbillAdapter: CCBillGatewayAdapter,
    pixAdapter: PixGatewayAdapter,
    cryptoAdapter: CryptoGatewayAdapter,
    tillAdapter?: TillGatewayAdapter,
  ) {
    this.registerAdapter(mockAdapter);
    this.registerAdapter(stripeAdapter);
    this.registerAdapter(paypalAdapter);
    this.registerAdapter(checkoutAdapter);
    this.registerAdapter(nuveiAdapter);
    this.registerAdapter(ccbillAdapter);
    this.registerAdapter(pixAdapter);
    this.registerAdapter(cryptoAdapter);
    if (tillAdapter) {
      this.registerAdapter(tillAdapter);
    }
  }

  /**
   * Registers a payment gateway adapter. Open for future providers (e.g. Adyen, Square, Razorpay, Klarna).
   */
  registerAdapter(adapter: IPaymentGatewayAdapter): void {
    const code = adapter.gatewayCode.toUpperCase();
    this.adapters.set(code, adapter);
    this.logger.log(`🔌 Payment Gateway registered: [${code}]`);
  }

  /**
   * Dynamically registers any new / custom provider at runtime without modifying code.
   */
  registerDynamicProvider(gatewayCode: GatewayCode, config: { endpoint?: string; supportedCurrencies?: string[] } = {}): IPaymentGatewayAdapter {
    const dynamicAdapter = new DynamicConfigurableGatewayAdapter(gatewayCode.toUpperCase(), config);
    this.registerAdapter(dynamicAdapter);
    return dynamicAdapter;
  }

  getAdapter(gatewayCode: GatewayCode): IPaymentGatewayAdapter {
    const code = gatewayCode.toUpperCase();
    let adapter = this.adapters.get(code);

    // If not statically registered, instantiate dynamic adapter on-the-fly for future providers!
    if (!adapter) {
      this.logger.warn(`Gateway [${code}] not found in static registry. Provisioning dynamic provider adapter...`);
      adapter = this.registerDynamicProvider(code);
    }

    return adapter;
  }

  hasAdapter(gatewayCode: GatewayCode): boolean {
    return this.adapters.has(gatewayCode.toUpperCase());
  }

  listSupportedGateways(): GatewayCode[] {
    return Array.from(this.adapters.keys());
  }
}
