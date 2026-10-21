import { CheckoutSessionsController } from './checkout-sessions.controller';
import { CheckoutSessionsService } from '../services/checkout-sessions.service';

describe('CheckoutSessionsController', () => {
  let controller: CheckoutSessionsController;
  let mockService: jest.Mocked<Partial<CheckoutSessionsService>>;

  beforeEach(() => {
    mockService = {
      createSession: jest.fn().mockResolvedValue({
        sessionId: 'cs_123',
        sessionUrl: 'https://checkout.hs-payments.com/pay/cs_123',
        merchantAccountCode: 'MA_01',
        amount: 25.0,
        currency: 'USD',
        status: 'OPEN',
        successUrl: 'https://test.com/success',
        cancelUrl: 'https://test.com/cancel',
        allowedPaymentMethods: ['CARD'],
        expiresAt: '2026-10-21T21:00:00.000Z',
        createdAt: '2026-10-21T20:30:00.000Z',
      }),
      getSession: jest.fn().mockResolvedValue({
        sessionId: 'cs_123',
        sessionUrl: 'https://checkout.hs-payments.com/pay/cs_123',
        merchantAccountCode: 'MA_01',
        amount: 25.0,
        currency: 'USD',
        status: 'OPEN',
        successUrl: 'https://test.com/success',
        cancelUrl: 'https://test.com/cancel',
        allowedPaymentMethods: ['CARD'],
        expiresAt: '2026-10-21T21:00:00.000Z',
        createdAt: '2026-10-21T20:30:00.000Z',
      }),
      expireSession: jest.fn().mockResolvedValue({
        sessionId: 'cs_123',
        sessionUrl: 'https://checkout.hs-payments.com/pay/cs_123',
        merchantAccountCode: 'MA_01',
        amount: 25.0,
        currency: 'USD',
        status: 'EXPIRED',
        successUrl: 'https://test.com/success',
        cancelUrl: 'https://test.com/cancel',
        allowedPaymentMethods: ['CARD'],
        expiresAt: '2026-10-21T21:00:00.000Z',
        createdAt: '2026-10-21T20:30:00.000Z',
      }),
    };

    controller = new CheckoutSessionsController(mockService as CheckoutSessionsService);
  });

  it('POST / should create session and return wrapped response', async () => {
    const res = await controller.createSession(
      {
        merchantAccountCode: 'MA_01',
        amount: 25.0,
        currency: 'USD',
        successUrl: 'https://test.com/success',
        cancelUrl: 'https://test.com/cancel',
      },
      'idemp-cs-123',
    );

    expect(res.success).toBe(true);
    expect(res.data.sessionId).toBe('cs_123');
    expect(mockService.createSession).toHaveBeenCalled();
  });

  it('GET /:sessionId should fetch session', async () => {
    const res = await controller.getSession('cs_123');
    expect(res.success).toBe(true);
    expect(res.data.sessionId).toBe('cs_123');
  });

  it('POST /:sessionId/expire should expire session', async () => {
    const res = await controller.expireSession('cs_123');
    expect(res.success).toBe(true);
    expect(res.data.status).toBe('EXPIRED');
  });
});
