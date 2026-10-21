import { Injectable, Logger } from '@nestjs/common';
import {
  IPaymentGatewayAdapter,
  GatewaySaleRequest,
  GatewayPaymentResult,
  GatewayRefundRequest,
  GatewayRefundResult,
  NormalizedErrorCode,
} from '../../interfaces/payment-gateway-adapter.interface';

@Injectable()
export class MockGatewayAdapter implements IPaymentGatewayAdapter {
  private readonly logger = new Logger(MockGatewayAdapter.name);
  readonly gatewayCode = 'MOCK';

  async sale(request: GatewaySaleRequest): Promise<GatewayPaymentResult> {
    this.logger.log(`[MOCK] Processing sale: ref=${request.transactionReference}, amount=${request.amount} ${request.currency}`);

    const cents = Math.round((request.amount % 1) * 100);

    // Simulate different PSP scenarios based on amount cents
    if (cents === 5) {
      // Soft decline: 05 Do Not Honor (CASCADABLE)
      return {
        success: false,
        status: 'DECLINED',
        rawResponseCode: '05',
        rawResponseMessage: 'Do Not Honor',
        normalizedErrorCode: NormalizedErrorCode.DO_NOT_HONOR,
        normalizedErrorMessage: 'Card issuer returned generic soft decline',
        isCascadable: true,
      };
    }

    if (cents === 99) {
      // Gateway timeout (CASCADABLE)
      return {
        success: false,
        status: 'ERROR',
        rawResponseCode: '504',
        rawResponseMessage: 'Gateway Timeout',
        normalizedErrorCode: NormalizedErrorCode.GATEWAY_TIMEOUT,
        normalizedErrorMessage: 'Upstream acquirer connection timed out',
        isCascadable: true,
      };
    }

    if (cents === 14) {
      // Hard decline: Invalid card (NON-CASCADABLE)
      return {
        success: false,
        status: 'DECLINED',
        rawResponseCode: '14',
        rawResponseMessage: 'Invalid Card Number',
        normalizedErrorCode: NormalizedErrorCode.INVALID_CARD_NUMBER,
        normalizedErrorMessage: 'Card number failed Luhn check',
        isCascadable: false,
      };
    }

    if (cents === 51) {
      return {
        success: false,
        status: 'DECLINED',
        rawResponseCode: '51',
        rawResponseMessage: 'Insufficient Funds',
        normalizedErrorCode: NormalizedErrorCode.INSUFFICIENT_FUNDS,
        normalizedErrorMessage: 'Card balance insufficient',
        isCascadable: false,
      };
    }

    // Default: Success
    const isWallet = Boolean(request.digitalWallet);
    const walletType = request.digitalWallet?.walletType;

    return {
      success: true,
      status: 'CAPTURED',
      gatewayTransactionId: `MOCK-TX-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      gatewayAuthCode: `AUTH-${Math.floor(100000 + Math.random() * 900000)}`,
      rawResponseCode: '00',
      rawResponseMessage: isWallet ? `Approved ${walletType} Payment` : 'Approved',
      cardDetails: {
        brand: (request.digitalWallet?.network as any) || (request.cardDetails?.cardNumber?.startsWith('4') ? 'VISA' : 'MASTERCARD'),
        last4: request.digitalWallet?.dpanLast4 || request.cardDetails?.last4 || request.cardDetails?.cardNumber?.slice(-4) || '4242',
        expMonth: request.cardDetails?.expMonth || '12',
        expYear: request.cardDetails?.expYear || '2028',
        isDigitalWallet: isWallet,
        walletType,
      },
      metadata: isWallet ? { walletType, liabilityShift: true } : undefined,
    };
  }

  async refund(request: GatewayRefundRequest): Promise<GatewayRefundResult> {
    this.logger.log(`[MOCK] Processing refund: ref=${request.refundReference}, origId=${request.originalGatewayTransactionId}`);
    return {
      success: true,
      gatewayRefundId: `MOCK-REF-${Date.now()}`,
      status: 'SUCCESS',
    };
  }

  async tokenize(request: { cardDetails: { cardNumber?: string; last4?: string; expMonth?: string; expYear?: string } }): Promise<GatewayPaymentResult> {
    const last4 = request.cardDetails.last4 || request.cardDetails.cardNumber?.slice(-4) || '4242';
    const brand = request.cardDetails.cardNumber?.startsWith('4') ? 'VISA' : 'MASTERCARD';
    this.logger.log(`[MOCK] Tokenizing card instrument: brand=${brand}, last4=${last4}`);

    return {
      success: true,
      status: 'CAPTURED',
      gatewayTransactionId: `tok_mock_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
      rawResponseCode: '00',
      rawResponseMessage: 'Tokenized successfully',
      cardDetails: {
        brand,
        last4,
        expMonth: request.cardDetails.expMonth || '12',
        expYear: request.cardDetails.expYear || '2028',
      },
    };
  }
}
