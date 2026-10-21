import { NotFoundException, BadRequestException } from '@nestjs/common';
import { CheckoutSessionsService } from './checkout-sessions.service';

describe('CheckoutSessionsService', () => {
  let service: CheckoutSessionsService;

  beforeEach(() => {
    // Tests run with in-memory fallback
    service = new CheckoutSessionsService();
  });

  it('should create an ephemeral checkout session with custom line items and valid TTL', async () => {
    const session = await service.createSession({
      merchantAccountCode: 'MA_GLOBAL_01',
      amount: 99.5,
      currency: 'USD',
      successUrl: 'https://shop.example.com/success',
      cancelUrl: 'https://shop.example.com/cancel',
      customerEmail: 'customer@domain.com',
      expiresInMinutes: 45,
      lineItems: [
        { name: 'Plan Tier 1', quantity: 1, unitAmount: 99.5 },
      ],
      allowedPaymentMethods: ['CARD', 'APPLE_PAY', 'GOOGLE_PAY'],
    });

    expect(session.sessionId).toMatch(/^cs_[a-f0-9]{32}$/);
    expect(session.status).toBe('OPEN');
    expect(session.amount).toBe(99.5);
    expect(session.currency).toBe('USD');
    expect(session.allowedPaymentMethods).toEqual(['CARD', 'APPLE_PAY', 'GOOGLE_PAY']);
    expect(session.sessionUrl).toContain(session.sessionId);
    expect(session.lineItems?.length).toBe(1);
    expect(new Date(session.expiresAt).getTime()).toBeGreaterThan(Date.now());
  });

  it('should retrieve an active checkout session by id', async () => {
    const created = await service.createSession({
      merchantAccountCode: 'MA_01',
      amount: 15.0,
      currency: 'EUR',
      successUrl: 'https://test.com/success',
      cancelUrl: 'https://test.com/cancel',
    });

    const retrieved = await service.getSession(created.sessionId);
    expect(retrieved.sessionId).toBe(created.sessionId);
    expect(retrieved.status).toBe('OPEN');
  });

  it('should throw NotFoundException if session does not exist', async () => {
    await expect(service.getSession('cs_nonexistent')).rejects.toThrow(NotFoundException);
  });

  it('should manually expire an open session', async () => {
    const created = await service.createSession({
      merchantAccountCode: 'MA_01',
      amount: 30.0,
      currency: 'USD',
      successUrl: 'https://test.com/success',
      cancelUrl: 'https://test.com/cancel',
    });

    const expired = await service.expireSession(created.sessionId);
    expect(expired.status).toBe('EXPIRED');
  });

  it('should complete an open session with a payment transaction ID', async () => {
    const created = await service.createSession({
      merchantAccountCode: 'MA_01',
      amount: 50.0,
      currency: 'USD',
      successUrl: 'https://test.com/success',
      cancelUrl: 'https://test.com/cancel',
    });

    const completed = await service.completeSession(created.sessionId, 'TX-123456');
    expect(completed.status).toBe('COMPLETED');
    expect(completed.paymentTransactionId).toBe('TX-123456');

    // Attempting to expire a completed session should throw BadRequestException
    await expect(service.expireSession(created.sessionId)).rejects.toThrow(BadRequestException);
  });
});
