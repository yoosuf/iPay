import { TillGatewayAdapter } from './till-gateway.adapter';
import { NormalizedErrorCode } from '../../interfaces/payment-gateway-adapter.interface';

describe('TillGatewayAdapter', () => {
  let adapter: TillGatewayAdapter;

  beforeEach(() => {
    adapter = new TillGatewayAdapter();
  });

  it('should have gatewayCode TILL', () => {
    expect(adapter.gatewayCode).toBe('TILL');
  });

  it('should successfully push a card-present sale to a physical terminal', async () => {
    const result = await adapter.sale({
      amount: 45.0,
      currency: 'AUD',
      channel: 'CARD_PRESENT',
      transactionReference: 'REF-POS-100',
      terminalSerialNumber: 'SN-V400M-1234',
    });

    expect(result.success).toBe(true);
    expect(result.status).toBe('CAPTURED');
    expect(result.gatewayTransactionId).toContain('TILL-POS-');
    expect(result.gatewayAuthCode).toContain('AUTH-TILL-');
    expect(result.metadata?.terminalSerialNumber).toBe('SN-V400M-1234');
    expect(result.metadata?.entryMode).toBe('CHIP_AND_PIN');
  });

  it('should simulate terminal offline / unreachable if amount ends in .12', async () => {
    const result = await adapter.sale({
      amount: 45.12,
      currency: 'AUD',
      channel: 'CARD_PRESENT',
      transactionReference: 'REF-POS-101',
    });

    expect(result.success).toBe(false);
    expect(result.status).toBe('DECLINED');
    expect(result.normalizedErrorCode).toBe(NormalizedErrorCode.TERMINAL_UNREACHABLE);
    expect(result.isCascadable).toBe(false);
  });

  it('should simulate terminal busy if amount ends in .13', async () => {
    const result = await adapter.sale({
      amount: 45.13,
      currency: 'AUD',
      channel: 'CARD_PRESENT',
      transactionReference: 'REF-POS-102',
    });

    expect(result.success).toBe(false);
    expect(result.status).toBe('DECLINED');
    expect(result.normalizedErrorCode).toBe(NormalizedErrorCode.TERMINAL_BUSY);
  });

  it('should pair a physical smart terminal', () => {
    const pairRes = adapter.pairTerminal({
      terminalSerialNumber: 'TILL-9988-ABC',
      merchantAccountCode: 'MA_RETAIL_SYDNEY',
      pairingCode: '123456',
    });

    expect(pairRes.success).toBe(true);
    expect(pairRes.status).toBe('PAIRED');
    expect(pairRes.terminalId).toBe('TILL-TERM-TILL-9988-ABC');
  });

  it('should process card-present refunds', async () => {
    const refundRes = await adapter.refund({
      originalGatewayTransactionId: 'TILL-POS-123',
      transactionReference: 'REF-POS-100',
      refundReference: 'REFUND-POS-01',
      amount: 10.0,
      currency: 'AUD',
    });

    expect(refundRes.success).toBe(true);
    expect(refundRes.status).toBe('SUCCESS');
    expect(refundRes.gatewayRefundId).toContain('TILL-REF-');
  });
});
