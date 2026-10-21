import { UnauthorizedException } from '@nestjs/common';
import * as crypto from 'crypto';
import { WebhooksService } from './webhooks.service';
import { PaymentTransactionEntity } from '../../database/entities/payment-transaction.entity';
import { Repository } from 'typeorm';

describe('WebhooksService', () => {
  let service: WebhooksService;
  let mockTxRepo: jest.Mocked<Partial<Repository<PaymentTransactionEntity>>>;

  beforeEach(() => {
    mockTxRepo = {
      findOne: jest.fn().mockImplementation(({ where }) => {
        if (where.transactionReference === 'TX-WH-001') {
          return Promise.resolve({
            id: 'tx_wh_1',
            tenantId: 'tenant_1',
            merchantAccountId: 'ma_1',
            transactionReference: 'TX-WH-001',
            amount: 50.0,
            currency: 'USD',
            status: 'PENDING',
          } as PaymentTransactionEntity);
        }
        return Promise.resolve(null);
      }),
      save: jest.fn().mockImplementation((e) => Promise.resolve(e)),
    };

    service = new WebhooksService(mockTxRepo as Repository<PaymentTransactionEntity>);
  });

  describe('verifyHmacSignature', () => {
    const secret = 'super_secret_webhook_key';
    const payload = JSON.stringify({ event: 'payment.succeeded', id: 'evt_123' });

    it('should return true for a valid signature', () => {
      const validSig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
      expect(service.verifyHmacSignature(payload, validSig, secret)).toBe(true);
    });

    it('should throw UnauthorizedException for an invalid signature', () => {
      expect(() => service.verifyHmacSignature(payload, 'deadbeef12345678', secret)).toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('processInboundWebhook', () => {
    const secret = 'test_webhook_secret_key_123';

    it('should verify Stripe webhook signature and update transaction status to CAPTURED', async () => {
      const nowSec = Math.floor(Date.now() / 1000);
      const payloadObj = {
        id: 'evt_stripe_100',
        type: 'payment_intent.succeeded',
        data: {
          object: {
            id: 'pi_test_100',
            metadata: { transactionReference: 'TX-WH-001' },
          },
        },
      };
      const rawPayload = JSON.stringify(payloadObj);
      const v1Sig = crypto
        .createHmac('sha256', secret)
        .update(`${nowSec}.${rawPayload}`)
        .digest('hex');

      const headers = {
        'stripe-signature': `t=${nowSec},v1=${v1Sig}`,
      };

      const res = await service.processInboundWebhook(
        'STRIPE',
        headers,
        payloadObj,
        rawPayload,
      );

      expect(res.received).toBe(true);
      expect(res.eventId).toBe('evt_stripe_100');
      expect(res.statusUpdated).toBe(true);
      expect(res.newStatus).toBe('CAPTURED');
      expect(mockTxRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'CAPTURED' }),
      );
    });

    it('should reject Stripe webhook if signature timestamp is too old (replay attack protection)', async () => {
      const staleSec = Math.floor(Date.now() / 1000) - 600; // 10 minutes ago (> 300s)
      const payloadObj = { id: 'evt_old' };
      const rawPayload = JSON.stringify(payloadObj);
      const v1Sig = crypto
        .createHmac('sha256', secret)
        .update(`${staleSec}.${rawPayload}`)
        .digest('hex');

      const headers = {
        'stripe-signature': `t=${staleSec},v1=${v1Sig}`,
      };

      await expect(
        service.processInboundWebhook('STRIPE', headers, payloadObj, rawPayload),
      ).rejects.toThrow('Stripe webhook signature timestamp drift exceeded');
    });

    it('should deduplicate incoming events and acknowledge with deduplicated: true', async () => {
      const payload = { id: 'evt_dup_01', type: 'charge.succeeded' };
      const raw = JSON.stringify(payload);
      const sig = crypto.createHmac('sha256', secret).update(raw).digest('hex');
      const headers = { 'x-webhook-signature': sig };

      // First run: processed
      const res1 = await service.processInboundWebhook('TILL', headers, payload, raw);
      expect(res1.received).toBe(true);
      expect(res1.deduplicated).toBeUndefined();

      // Second run: deduplicated
      const res2 = await service.processInboundWebhook('TILL', headers, payload, raw);
      expect(res2.received).toBe(true);
      expect(res2.deduplicated).toBe(true);
    });
  });
});
