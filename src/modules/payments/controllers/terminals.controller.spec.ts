import { TerminalsController } from './terminals.controller';
import { CascadingOrchestratorService } from '../../routing/cascading-orchestrator.service';
import { TillGatewayAdapter } from '../../gateways/adapters/till/till-gateway.adapter';

describe('TerminalsController', () => {
  let controller: TerminalsController;
  let mockOrchestrator: jest.Mocked<Partial<CascadingOrchestratorService>>;
  let mockTillAdapter: jest.Mocked<Partial<TillGatewayAdapter>>;

  beforeEach(() => {
    mockOrchestrator = {
      executeCharge: jest.fn().mockResolvedValue({
        success: true,
        status: 'CAPTURED',
        transactionReference: 'REF-TERM-01',
        amount: 85.0,
        currency: 'AUD',
        routingSummary: {
          initialGateway: 'TILL',
          finalGateway: 'TILL',
          cascaded: false,
          cascadeAttemptsCount: 1,
          ruleMatched: 'DEFAULT',
          auditLog: [],
        },
      } as any),
    };

    mockTillAdapter = {
      pairTerminal: jest.fn().mockReturnValue({
        success: true,
        terminalId: 'TILL-TERM-123',
        status: 'PAIRED',
        message: 'Paired successfully',
      }),
    };

    controller = new TerminalsController(
      mockOrchestrator as CascadingOrchestratorService,
      mockTillAdapter as TillGatewayAdapter,
    );
  });

  it('POST /pair should pair physical terminal', () => {
    const res = controller.pairTerminal({
      terminalSerialNumber: 'SN-V400M-99',
      merchantAccountCode: 'MA_RETAIL_01',
      pairingCode: '654321',
    });

    expect(res.success).toBe(true);
    expect(res.data.status).toBe('PAIRED');
    expect(mockTillAdapter.pairTerminal).toHaveBeenCalled();
  });

  it('POST /sale should push card-present transaction to orchestrator', async () => {
    const res = await controller.pushTerminalSale(
      {
        merchantAccountCode: 'MA_RETAIL_01',
        terminalSerialNumber: 'SN-V400M-99',
        amount: 85.0,
        currency: 'AUD',
        transactionReference: 'REF-TERM-01',
      },
      'idemp-term-abc',
    );

    expect(res.success).toBe(true);
    expect(mockOrchestrator.executeCharge).toHaveBeenCalledWith(
      expect.objectContaining({
        merchantAccountCode: 'MA_RETAIL_01',
        terminalSerialNumber: 'SN-V400M-99',
        channel: 'CARD_PRESENT',
        idempotencyKey: 'idemp-term-abc',
      }),
    );
  });

  it('POST /cancel should cancel active prompt', () => {
    const res = controller.cancelTerminalSale({
      merchantAccountCode: 'MA_RETAIL_01',
      terminalSerialNumber: 'SN-V400M-99',
      transactionReference: 'REF-TERM-01',
    });

    expect(res.success).toBe(true);
    expect(res.message).toContain('SN-V400M-99');
  });
});
