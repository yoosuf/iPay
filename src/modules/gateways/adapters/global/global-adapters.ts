import { Injectable, Logger } from '@nestjs/common';
import {
  IPaymentGatewayAdapter,
  GatewaySaleRequest,
  GatewayPaymentResult,
  GatewayRefundRequest,
  GatewayRefundResult,
  NormalizedErrorCode,
} from '../../interfaces/payment-gateway-adapter.interface';

/**
 * Stripe Gateway Adapter — Global Tier-1 Cards & Digital Wallets
 */
@Injectable()
export class StripeGatewayAdapter implements IPaymentGatewayAdapter {
  private readonly logger = new Logger(StripeGatewayAdapter.name);
  readonly gatewayCode = 'STRIPE';

  async sale(request: GatewaySaleRequest): Promise<GatewayPaymentResult> {
    this.logger.log(`[STRIPE] Processing PaymentIntent: ref=${request.transactionReference}, amount=${request.amount} ${request.currency}`);

    const cents = Math.round((request.amount % 1) * 100);
    // Simulate soft decline if amount ends in .05
    if (cents === 5) {
      return {
        success: false,
        status: 'DECLINED',
        rawResponseCode: 'card_declined',
        rawResponseMessage: 'Your card was declined by issuing bank (do_not_honor).',
        normalizedErrorCode: NormalizedErrorCode.DO_NOT_HONOR,
        normalizedErrorMessage: 'Card issuer returned soft decline. Eligible for cascade.',
        isCascadable: true,
      };
    }

    const isWallet = Boolean(request.digitalWallet);
    const walletType = request.digitalWallet?.walletType;
    if (isWallet) {
      this.logger.log(`[STRIPE] Processing Digital Wallet [${walletType}]: token=${request.digitalWallet?.token || 'DPAN_PAYLOAD'}`);
    }

    return {
      success: true,
      status: 'CAPTURED',
      gatewayTransactionId: `pi_${Date.now()}_secret_${Math.floor(Math.random() * 100000)}`,
      gatewayAuthCode: `AUTH-STRIPE-${Math.floor(100000 + Math.random() * 900000)}`,
      rawResponseCode: 'succeeded',
      rawResponseMessage: isWallet ? `${walletType} PaymentIntent succeeded` : 'PaymentIntent succeeded',
      cardDetails: {
        brand: (request.digitalWallet?.network as any) || (request.cardDetails?.cardNumber?.startsWith('4') ? 'VISA' : 'MASTERCARD'),
        last4: request.digitalWallet?.dpanLast4 || request.cardDetails?.last4 || request.cardDetails?.cardNumber?.slice(-4) || '4242',
        isDigitalWallet: isWallet,
        walletType,
      },
      metadata: isWallet ? { walletType, liabilityShift: true } : undefined,
    };
  }

  async refund(request: GatewayRefundRequest): Promise<GatewayRefundResult> {
    this.logger.log(`[STRIPE] Refunding charge: ${request.originalGatewayTransactionId}`);
    return {
      success: true,
      gatewayRefundId: `re_${Date.now()}`,
      status: 'SUCCESS',
    };
  }

  async tokenize(request: { cardDetails: { cardNumber?: string; last4?: string; expMonth?: string; expYear?: string } }): Promise<GatewayPaymentResult> {
    const last4 = request.cardDetails.last4 || request.cardDetails.cardNumber?.slice(-4) || '4242';
    const brand = request.cardDetails.cardNumber?.startsWith('4') ? 'VISA' : 'MASTERCARD';
    this.logger.log(`[STRIPE] Creating Customer PaymentMethod token: brand=${brand}, last4=${last4}`);

    return {
      success: true,
      status: 'CAPTURED',
      gatewayTransactionId: `pm_${Date.now()}_tok_${Math.random().toString(36).substring(2, 9)}`,
      rawResponseCode: 'succeeded',
      rawResponseMessage: 'PaymentMethod created',
      cardDetails: {
        brand,
        last4,
        expMonth: request.cardDetails.expMonth || '12',
        expYear: request.cardDetails.expYear || '2028',
      },
    };
  }
}

/**
 * PayPal Gateway Adapter — Global Wallets, Venmo & Pay-in-4
 */
@Injectable()
export class PayPalGatewayAdapter implements IPaymentGatewayAdapter {
  private readonly logger = new Logger(PayPalGatewayAdapter.name);
  readonly gatewayCode = 'PAYPAL';

  async sale(request: GatewaySaleRequest): Promise<GatewayPaymentResult> {
    this.logger.log(`[PAYPAL] Creating v2/checkout/orders: ref=${request.transactionReference}, amount=${request.amount} ${request.currency}`);

    const orderId = `PAYPAL-ORD-${Date.now()}`;
    const approvalUrl = `https://www.paypal.com/checkoutnow?token=${orderId}`;

    return {
      success: true,
      status: 'PENDING',
      gatewayTransactionId: orderId,
      checkoutUrl: approvalUrl,
      rawResponseCode: 'CREATED',
      rawResponseMessage: 'Order created; customer approval required',
      metadata: {
        orderId,
        approvalUrl,
        supportedMethods: ['PAYPAL_WALLET', 'VENMO', 'PAY_IN_4'],
      },
    };
  }

  async refund(request: GatewayRefundRequest): Promise<GatewayRefundResult> {
    this.logger.log(`[PAYPAL] Refunding capture: ${request.originalGatewayTransactionId}`);
    return {
      success: true,
      gatewayRefundId: `PAYPAL-REF-${Date.now()}`,
      status: 'SUCCESS',
    };
  }
}

/**
 * Checkout.com Gateway Adapter — Primary Global Acquirer
 */
@Injectable()
export class CheckoutGatewayAdapter implements IPaymentGatewayAdapter {
  private readonly logger = new Logger(CheckoutGatewayAdapter.name);
  readonly gatewayCode = 'CHECKOUT';

  async sale(request: GatewaySaleRequest): Promise<GatewayPaymentResult> {
    this.logger.log(`[CHECKOUT] Processing sale: ref=${request.transactionReference}, amount=${request.amount}`);
    
    const cents = Math.round((request.amount % 1) * 100);
    if (cents === 5) {
      return {
        success: false,
        status: 'DECLINED',
        rawResponseCode: '20005',
        rawResponseMessage: 'Issuer Decline: Do Not Honor',
        normalizedErrorCode: NormalizedErrorCode.DO_NOT_HONOR,
        normalizedErrorMessage: 'Card issuing bank soft declined. Eligible for cascade.',
        isCascadable: true,
      };
    }

    const isWallet = Boolean(request.digitalWallet);
    const walletType = request.digitalWallet?.walletType;

    return {
      success: true,
      status: 'CAPTURED',
      gatewayTransactionId: `CKO-${Date.now()}`,
      gatewayAuthCode: `AUTH-CKO-${Math.floor(100000 + Math.random() * 900000)}`,
      rawResponseCode: '10000',
      rawResponseMessage: isWallet ? `Approved ${walletType} Payment` : 'Approved',
      cardDetails: {
        brand: (request.digitalWallet?.network as any) || 'VISA',
        last4: request.digitalWallet?.dpanLast4 || request.cardDetails?.last4 || '4242',
        isDigitalWallet: isWallet,
        walletType,
      },
      metadata: isWallet ? { walletType, liabilityShift: true } : undefined,
    };
  }

  async refund(request: GatewayRefundRequest): Promise<GatewayRefundResult> {
    return {
      success: true,
      gatewayRefundId: `CKO-REF-${Date.now()}`,
      status: 'SUCCESS',
    };
  }
}

/**
 * Nuvei Gateway Adapter — Secondary Global Cascade Acquirer
 */
@Injectable()
export class NuveiGatewayAdapter implements IPaymentGatewayAdapter {
  private readonly logger = new Logger(NuveiGatewayAdapter.name);
  readonly gatewayCode = 'NUVEI';

  async sale(request: GatewaySaleRequest): Promise<GatewayPaymentResult> {
    this.logger.log(`[NUVEI] Processing cascaded sale: ref=${request.transactionReference}, amount=${request.amount}`);
    return {
      success: true,
      status: 'CAPTURED',
      gatewayTransactionId: `NUV-${Date.now()}`,
      gatewayAuthCode: `AUTH-NUV-${Math.floor(100000 + Math.random() * 900000)}`,
      rawResponseCode: '0',
      rawResponseMessage: 'SUCCESS',
      cardDetails: {
        brand: 'VISA',
        last4: request.cardDetails?.last4 || '4242',
      },
    };
  }

  async refund(request: GatewayRefundRequest): Promise<GatewayRefundResult> {
    return {
      success: true,
      gatewayRefundId: `NUV-REF-${Date.now()}`,
      status: 'SUCCESS',
    };
  }
}

/**
 * CCBill Gateway Adapter — High-Conversion Digital Goods & Creator Acquirer
 */
@Injectable()
export class CCBillGatewayAdapter implements IPaymentGatewayAdapter {
  private readonly logger = new Logger(CCBillGatewayAdapter.name);
  readonly gatewayCode = 'CCBILL';

  async sale(request: GatewaySaleRequest): Promise<GatewayPaymentResult> {
    this.logger.log(`[CCBILL] Processing high-conversion creator sale: ref=${request.transactionReference}`);
    return {
      success: true,
      status: 'CAPTURED',
      gatewayTransactionId: `CCB-${Date.now()}`,
      gatewayAuthCode: `AUTH-CCB-${Math.floor(100000 + Math.random() * 900000)}`,
      rawResponseCode: 'APPROVED',
      cardDetails: {
        brand: 'MASTERCARD',
        last4: request.cardDetails?.last4 || '5555',
      },
    };
  }

  async refund(request: GatewayRefundRequest): Promise<GatewayRefundResult> {
    return {
      success: true,
      gatewayRefundId: `CCB-REF-${Date.now()}`,
      status: 'SUCCESS',
    };
  }
}

/**
 * Pix Gateway Adapter — Brazil Instant Local Bank Rail (0% Chargeback)
 */
@Injectable()
export class PixGatewayAdapter implements IPaymentGatewayAdapter {
  private readonly logger = new Logger(PixGatewayAdapter.name);
  readonly gatewayCode = 'PIX';

  async sale(request: GatewaySaleRequest): Promise<GatewayPaymentResult> {
    this.logger.log(`[PIX] Initializing instant Pix QR payment for amount=${request.amount} BRL`);
    const pixCode = `00020126580014br.gov.bcb.pix0136${Date.now()}520400005303986540${request.amount}5802BR5913HS_PAYMENTS6008BRASILIA62070503***6304`;
    return {
      success: true,
      status: 'PENDING',
      gatewayTransactionId: `PIX-${Date.now()}`,
      depositDetails: {
        addressOrPixKey: pixCode,
        qrCodeUrl: `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(pixCode)}`,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000), // 15 mins TTL
      },
    };
  }

  async refund(request: GatewayRefundRequest): Promise<GatewayRefundResult> {
    return {
      success: true,
      gatewayRefundId: `PIX-REF-${Date.now()}`,
      status: 'SUCCESS',
    };
  }
}

/**
 * Crypto Gateway Adapter — USDT / USDC Stablecoin Un-blockable Rails
 */
@Injectable()
export class CryptoGatewayAdapter implements IPaymentGatewayAdapter {
  private readonly logger = new Logger(CryptoGatewayAdapter.name);
  readonly gatewayCode = 'CRYPTO';

  async sale(request: GatewaySaleRequest): Promise<GatewayPaymentResult> {
    this.logger.log(`[CRYPTO] Provisioning stablecoin deposit address for ref=${request.transactionReference}`);
    const depositAddress = `0x71C${Date.now().toString(16)}B892a095E7C2A5` + '000000000000000000'.slice(0, 18);
    return {
      success: true,
      status: 'PENDING',
      gatewayTransactionId: `CRYPTO-${Date.now()}`,
      depositDetails: {
        addressOrPixKey: depositAddress,
        qrCodeUrl: `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${depositAddress}`,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000), // 1 hour TTL
      },
    };
  }

  async refund(request: GatewayRefundRequest): Promise<GatewayRefundResult> {
    return {
      success: true,
      gatewayRefundId: `CRYPTO-REF-${Date.now()}`,
      status: 'SUCCESS',
    };
  }
}

/**
 * Pluggable Custom Gateway Adapter — Keep room open for any future provider
 * (e.g. Adyen, Square, Razorpay, Worldpay, Klarna, dLocal, MercadoPago)
 */
export class DynamicConfigurableGatewayAdapter implements IPaymentGatewayAdapter {
  private readonly logger = new Logger(DynamicConfigurableGatewayAdapter.name);

  constructor(
    readonly gatewayCode: string,
    private readonly config: {
      endpoint?: string;
      supportedCurrencies?: string[];
    } = {},
  ) {}

  async sale(request: GatewaySaleRequest): Promise<GatewayPaymentResult> {
    this.logger.log(`[${this.gatewayCode}] Dynamically processing transaction: ref=${request.transactionReference}`);
    return {
      success: true,
      status: 'CAPTURED',
      gatewayTransactionId: `${this.gatewayCode}-${Date.now()}`,
      gatewayAuthCode: `AUTH-${this.gatewayCode}-${Math.floor(100000 + Math.random() * 900000)}`,
      rawResponseCode: '00',
      rawResponseMessage: 'Approved by Dynamic Adapter',
      cardDetails: {
        brand: 'VISA',
        last4: request.cardDetails?.last4 || '4242',
      },
    };
  }

  async refund(request: GatewayRefundRequest): Promise<GatewayRefundResult> {
    return {
      success: true,
      gatewayRefundId: `${this.gatewayCode}-REF-${Date.now()}`,
      status: 'SUCCESS',
    };
  }
}
