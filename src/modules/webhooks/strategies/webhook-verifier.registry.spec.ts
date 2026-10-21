import { UnauthorizedException } from '@nestjs/common';
import * as crypto from 'crypto';
import { StripeWebhookVerificationStrategy } from './stripe-webhook-verification.strategy';
import { CheckoutWebhookVerificationStrategy } from './checkout-webhook-verification.strategy';
import { TillWebhookVerificationStrategy } from './till-webhook-verification.strategy';
import { StandardHmacWebhookVerificationStrategy } from './standard-hmac-webhook-verification.strategy';
import { WebhookVerifierRegistry } from './webhook-verifier.registry';

describe('WebhookVerifierRegistry & Strategies (OCP & Security)', () => {
  let registry: WebhookVerifierRegistry;
  const secret = 'webhook_test_secret_123';

  beforeEach(() => {
    const stripe = new StripeWebhookVerificationStrategy();
    const checkout = new CheckoutWebhookVerificationStrategy();
    const till = new TillWebhookVerificationStrategy();
    const fallback = new StandardHmacWebhookVerificationStrategy();
    registry = new WebhookVerifierRegistry(stripe, checkout, till, fallback);
  });

  describe('Stripe Strategy', () => {
    it('should verify valid Stripe signature within tolerance window', () => {
      const payload = JSON.stringify({ id: 'evt_stripe_100', type: 'payment_intent.succeeded' });
      const nowSec = Math.floor(Date.now() / 1000);
      const signedPayload = `${nowSec}.${payload}`;
      const v1Sig = crypto.createHmac('sha256', secret).update(Buffer.from(signedPayload)).digest('hex');

      const headers = {
        'stripe-signature': `t=${nowSec},v1=${v1Sig}`,
      };

      const result = registry.verify({
        gatewayCode: 'STRIPE',
        headers,
        rawPayload: payload,
        secret,
      });

      expect(result).toBe(true);
    });

    it('should reject Stripe signature with timestamp drift > 300s', () => {
      const payload = JSON.stringify({ id: 'evt_old', type: 'payment_intent.succeeded' });
      const expiredSec = Math.floor(Date.now() / 1000) - 360; // 6 mins ago
      const signedPayload = `${expiredSec}.${payload}`;
      const v1Sig = crypto.createHmac('sha256', secret).update(Buffer.from(signedPayload)).digest('hex');

      const headers = {
        'stripe-signature': `t=${expiredSec},v1=${v1Sig}`,
      };

      expect(() =>
        registry.verify({
          gatewayCode: 'STRIPE',
          headers,
          rawPayload: payload,
          secret,
        }),
      ).toThrow(UnauthorizedException);
    });
  });

  describe('Checkout Strategy', () => {
    it('should verify valid Checkout.com signature', () => {
      const payload = JSON.stringify({ event_type: 'payment_captured' });
      const signature = crypto.createHmac('sha256', secret).update(Buffer.from(payload)).digest('hex');

      const headers = {
        'cko-signature': signature,
      };

      const result = registry.verify({
        gatewayCode: 'CHECKOUT',
        headers,
        rawPayload: payload,
        secret,
      });

      expect(result).toBe(true);
    });
  });

  describe('Till Strategy', () => {
    it('should verify valid Till terminal signature', () => {
      const payload = JSON.stringify({ event: 'terminal.sale.success' });
      const signature = crypto.createHmac('sha256', secret).update(Buffer.from(payload)).digest('hex');

      const headers = {
        'x-till-signature': signature,
      };

      const result = registry.verify({
        gatewayCode: 'TILL',
        headers,
        rawPayload: payload,
        secret,
      });

      expect(result).toBe(true);
    });
  });
});
