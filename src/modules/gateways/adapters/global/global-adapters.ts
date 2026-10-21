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
 * Checkout.com Gateway Adapter — Primary Global Acquirer
 */
@Injectable()
export class CheckoutGatewayAdapter implements IPaymentGatewayAdapter {
  private readonly logger = new Logger(CheckoutGatewayAdapter.name);
  readonly gatewayCode = 'CHECKOUT';

  async sale(request: GatewaySaleRequest): Promise<GatewayPaymentResult> {
    this.logger.log(`[CHECKOUT] Processing sale: ref=${request.transactionReference}, amount=${request.amount}`);
    
    // Simulate issuer soft decline for testing cascade (e.g. if amount ends in .05 or test trigger)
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

    return {
      success: true,
      status: 'CAPTURED',
      gatewayTransactionId: `CKO-${Date.now()}`,
      gatewayAuthCode: `AUTH-CKO-${Math.floor(100000 + Math.random() * 900000)}`,
      rawResponseCode: '10000',
      rawResponseMessage: 'Approved',
      cardDetails: {
        brand: 'VISA',
        last4: request.cardDetails?.last4 || '4242',
      },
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
