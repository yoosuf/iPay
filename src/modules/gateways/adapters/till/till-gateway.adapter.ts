import { Injectable, Logger } from '@nestjs/common';
import {
  IPaymentGatewayAdapter,
  GatewaySaleRequest,
  GatewayPaymentResult,
  GatewayRefundRequest,
  GatewayRefundResult,
  NormalizedErrorCode,
} from '../../interfaces/payment-gateway-adapter.interface';

export interface TerminalPairRequest {
  terminalSerialNumber: string;
  merchantAccountCode: string;
  pairingCode?: string;
  model?: string;
}

export interface TerminalPairResult {
  success: boolean;
  terminalId: string;
  status: 'PAIRED' | 'FAILED';
  message: string;
}

/**
 * Till Payments Gateway Adapter (Card-Present Cloud POS & Retail Terminals).
 * Supports cloud pairing and pushing payment prompts to physical smart terminals.
 */
@Injectable()
export class TillGatewayAdapter implements IPaymentGatewayAdapter {
  private readonly logger = new Logger(TillGatewayAdapter.name);
  readonly gatewayCode = 'TILL';

  async sale(request: GatewaySaleRequest): Promise<GatewayPaymentResult> {
    const terminalSn = request.terminalSerialNumber || 'TERM-SN-DEFAULT';
    this.logger.log(
      `[TILL] Pushing Card-Present prompt to terminal [${terminalSn}]: ref=${request.transactionReference}, amount=${request.amount} ${request.currency}`,
    );

    const cents = Math.round((request.amount % 1) * 100);

    // Simulate terminal unreachable if amount ends in .12
    if (cents === 12) {
      return {
        success: false,
        status: 'DECLINED',
        rawResponseCode: 'TERMINAL_UNREACHABLE',
        rawResponseMessage: 'Physical terminal offline or unreachable',
        normalizedErrorCode: NormalizedErrorCode.TERMINAL_UNREACHABLE,
        normalizedErrorMessage: 'POS terminal device offline or network unreachable',
        isCascadable: false,
      };
    }

    // Simulate terminal busy if amount ends in .13
    if (cents === 13) {
      return {
        success: false,
        status: 'DECLINED',
        rawResponseCode: 'TERMINAL_BUSY',
        rawResponseMessage: 'Terminal currently in use by another customer',
        normalizedErrorCode: NormalizedErrorCode.TERMINAL_BUSY,
        normalizedErrorMessage: 'POS terminal busy; please retry prompt',
        isCascadable: false,
      };
    }

    return {
      success: true,
      status: 'CAPTURED',
      gatewayTransactionId: `TILL-POS-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      gatewayAuthCode: `AUTH-TILL-${Math.floor(100000 + Math.random() * 900000)}`,
      rawResponseCode: '00',
      rawResponseMessage: 'Card-Present EMV Transaction Approved',
      cardDetails: {
        brand: 'VISA',
        last4: request.cardDetails?.last4 || '8821',
      },
      metadata: {
        terminalSerialNumber: terminalSn,
        entryMode: 'CHIP_AND_PIN',
        aid: 'A0000000031010',
      },
    };
  }

  async refund(request: GatewayRefundRequest): Promise<GatewayRefundResult> {
    this.logger.log(`[TILL] Processing Card-Present refund: ${request.refundReference}`);
    return {
      success: true,
      gatewayRefundId: `TILL-REF-${Date.now()}`,
      status: 'SUCCESS',
    };
  }

  pairTerminal(req: TerminalPairRequest): TerminalPairResult {
    this.logger.log(`[TILL] Pairing terminal: SN=${req.terminalSerialNumber} for ${req.merchantAccountCode}`);
    return {
      success: true,
      terminalId: `TILL-TERM-${req.terminalSerialNumber}`,
      status: 'PAIRED',
      message: `Terminal ${req.terminalSerialNumber} successfully paired with merchant ${req.merchantAccountCode}`,
    };
  }
}
