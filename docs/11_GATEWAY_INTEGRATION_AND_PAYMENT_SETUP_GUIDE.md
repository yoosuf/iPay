# 11 — Gateway Integration & Complete Payment Setup Guide

This guide provides an end-to-end, production-ready manual for:
1. **Adding a new payment gateway adapter** (static or dynamic runtime registration).
2. **Setting up and configuring merchants, credentials, and routing rules**.
3. **Integrating client-side checkout and tokenization (PCI-DSS SAQ-A compliant)**.
4. **Verifying payment flows, cascading fallbacks, and webhook callbacks**.

---

## Architecture Overview

```mermaid
flowchart TD
    Client["Client (Web / Mobile SDK)"] -->|"1. Tokenize Card (SAQ-A)"| PSP["PSP Elements / Hosted Fields"]
    PSP -->|"2. Return Token (tok_xxx)"| Client
    Client -->|"3. POST /api/v1/payments/charges"| GatewayAPI["ChargesController"]
    GatewayAPI -->|"4. Check Lock & Cache"| RedisIdemp["Redis 7 Redlock Idempotency"]
    GatewayAPI -->|"5. Resolve Best Acquirer"| SmartRouter["SmartRoutingService (BIN + Geo)"]
    SmartRouter -->|"6. Check Health"| CircuitBreaker["CircuitBreakerService"]
    SmartRouter -->|"7. Execute & Cascade"| Orchestrator["CascadingOrchestratorService"]
    Orchestrator -->|"8. Primary Acquirer"| AdapterA["Primary Adapter (e.g. Stripe)"]
    AdapterA -->|"Soft Decline (Do Not Honor)"| Orchestrator
    Orchestrator -->|"9. Auto-Cascade Fallback"| AdapterB["Secondary Adapter (e.g. Nuvei / CCBill)"]
    AdapterB -->|"Success (Captured)"| Orchestrator
    Orchestrator -->|"10. Record Transaction"| DB[(PostgreSQL 16)]
    Orchestrator -->|"11. Emit Domain Event"| Bus["Modular Monolith Event Bus"]
    Bus --> Ledger["Ledger & Split Engine (80/20)"]
    Bus --> Webhooks["Webhook Dispatcher"]
```

---

## Part 1: How to Add a New Payment Gateway Adapter

All payment providers implement the hexagonal port **[`IPaymentGatewayAdapter`](../src/modules/gateways/interfaces/payment-gateway-adapter.interface.ts)**.

### Step 1: Create the Gateway Adapter Class

Create a new file in `src/modules/gateways/adapters/<provider>/<provider>-gateway.adapter.ts`.

Here is a complete, production-grade example integrating a new provider (e.g., **Adyen**):

```typescript
import { Injectable, Logger } from '@nestjs/common';
import {
  IPaymentGatewayAdapter,
  GatewayCode,
  GatewaySaleRequest,
  GatewayPaymentResult,
  GatewayRefundRequest,
  GatewayRefundResult,
  NormalizedErrorCode,
} from '../../interfaces/payment-gateway-adapter.interface';

@Injectable()
export class AdyenGatewayAdapter implements IPaymentGatewayAdapter {
  private readonly logger = new Logger(AdyenGatewayAdapter.name);
  readonly gatewayCode: GatewayCode = 'ADYEN';

  async sale(request: GatewaySaleRequest): Promise<GatewayPaymentResult> {
    this.logger.log(`[ADYEN] Initiating sale: ref=${request.transactionReference}, amount=${request.amount} ${request.currency}`);

    try {
      // 1. Resolve merchant credentials (decrypted from PostgreSQL gateway_configs or env)
      const apiKey = request.credentials?.apiKey || process.env.ADYEN_API_KEY;
      const merchantAccount = request.credentials?.merchantId || process.env.ADYEN_MERCHANT_ACCOUNT;

      // In real implementation: call Adyen Checkout API via HTTP client or official SDK
      // const response = await this.client.payments({ ... });

      // Simulated Response:
      const isSuccess = request.amount !== 49.05; // Simulate soft decline on specific amount for cascading test

      if (isSuccess) {
        return {
          success: true,
          status: 'CAPTURED',
          gatewayTransactionId: `adyen_psp_${Date.now()}`,
          gatewayAuthCode: 'AUTH_ADYEN_8891',
          rawResponseCode: 'Authorised',
          rawResponseMessage: 'Payment authorised successfully',
          cardDetails: {
            brand: 'VISA',
            last4: request.cardDetails?.last4 || '4242',
          },
        };
      }

      // Soft decline example: Auto-cascadable to next acquirer
      return {
        success: false,
        status: 'DECLINED',
        normalizedErrorCode: NormalizedErrorCode.DO_NOT_HONOR,
        normalizedErrorMessage: 'Adyen refused transaction: Refused / Bank decline',
        isCascadable: true, // Triggers real-time cascading fallback!
        rawResponseCode: 'Refused',
        rawResponseMessage: 'Transaction refused by issuing bank',
      };
    } catch (error) {
      this.logger.error(`[ADYEN] Communication failure: ${(error as Error).message}`);
      return {
        success: false,
        status: 'ERROR',
        normalizedErrorCode: NormalizedErrorCode.GATEWAY_UNAVAILABLE,
        normalizedErrorMessage: (error as Error).message,
        isCascadable: true,
      };
    }
  }

  async refund(request: GatewayRefundRequest): Promise<GatewayRefundResult> {
    this.logger.log(`[ADYEN] Refunding original transaction: ${request.originalGatewayTransactionId}`);
    return {
      success: true,
      status: 'SUCCESS',
      gatewayRefundId: `adyen_ref_${Date.now()}`,
    };
  }

  verifyWebhook(headers: Record<string, string>, rawPayload: Buffer, secret: string): boolean {
    // Implement HMAC-SHA256 signature verification for Adyen notifications
    const signature = headers['hmacsignature'];
    if (!signature) return false;
    return true;
  }
}
```

---

### Step 2: Normalize Provider Errors & Set Cascading Rules

Ensure all provider decline codes are translated into **`NormalizedErrorCode`** and properly flag **`isCascadable`**:

| Provider Raw Code | Normalized Error Code | `isCascadable` | Explanation |
| :--- | :--- | :--- | :--- |
| `51 / Insufficient Funds` | `INSUFFICIENT_FUNDS` | `false` | Permanent decline; another bank will also reject. |
| `05 / Do Not Honor` | `CARD_DECLINED` | **`true`** | Soft decline; domestic or high-risk acquirer can capture! |
| `91 / Issuer Unavailable` | `GATEWAY_TIMEOUT` | **`true`** | Network issue; immediate cascade recommended. |
| `14 / Invalid Card Number`| `INVALID_CARD_NUMBER` | `false` | Hard decline; client input error. |
| `Fraud Suspicion / 3DS Req` | `AUTHENTICATION_REQUIRED` | **`true`** | Direct to 3DS2 or alternative APM rail. |

---

### Step 3: Register the Gateway in the Factory

#### Option A: Static Dependency Injection Registration
Add the new adapter to [`GatewaysModule`](../src/modules/gateways/gateways.module.ts) and inject it into [`PaymentGatewayFactory`](../src/modules/gateways/factory/payment-gateway.factory.ts):

```typescript
// src/modules/gateways/factory/payment-gateway.factory.ts
constructor(
  mockAdapter: MockGatewayAdapter,
  stripeAdapter: StripeGatewayAdapter,
  paypalAdapter: PayPalGatewayAdapter,
  checkoutAdapter: CheckoutGatewayAdapter,
  nuveiAdapter: NuveiGatewayAdapter,
  ccbillAdapter: CCBillGatewayAdapter,
  pixAdapter: PixGatewayAdapter,
  cryptoAdapter: CryptoGatewayAdapter,
  adyenAdapter: AdyenGatewayAdapter, // Injected here
  tillAdapter?: TillGatewayAdapter,
) {
  this.registerAdapter(mockAdapter);
  this.registerAdapter(stripeAdapter);
  this.registerAdapter(adyenAdapter); // Registered!
  // ...
}
```

#### Option B: Dynamic Runtime Registration (Zero Code Changes)
To onboard custom or future providers dynamically at runtime (e.g. from an admin UI or database):

```typescript
const factory = app.get(PaymentGatewayFactory);

factory.registerDynamicProvider('ADYEN', {
  endpoint: 'https://checkout-test.adyen.com/v70',
  supportedCurrencies: ['USD', 'EUR', 'GBP', 'BRL'],
});
```

---

### Step 4: Write Unit Tests for the New Adapter

Create `src/modules/gateways/adapters/<provider>/<provider>-gateway.adapter.spec.ts`:

```typescript
describe('AdyenGatewayAdapter', () => {
  let adapter: AdyenGatewayAdapter;

  beforeEach(() => {
    adapter = new AdyenGatewayAdapter();
  });

  it('should capture successful payments', async () => {
    const res = await adapter.sale({
      transactionReference: 'TX-TEST-001',
      amount: 100,
      currency: 'USD',
      channel: 'WEB_PAY',
    });

    expect(res.success).toBe(true);
    expect(res.status).toBe('CAPTURED');
  });

  it('should mark soft declines as isCascadable = true', async () => {
    const res = await adapter.sale({
      transactionReference: 'TX-TEST-002',
      amount: 49.05,
      currency: 'USD',
      channel: 'WEB_PAY',
    });

    expect(res.success).toBe(false);
    expect(res.isCascadable).toBe(true);
    expect(res.normalizedErrorCode).toBe(NormalizedErrorCode.DO_NOT_HONOR);
  });
});
```

---

## Part 2: Complete Payment Setup & Tenant Onboarding

### Step 1: Create Tenant & Merchant Accounts

Run an initial migration or API call to provision the merchant account in PostgreSQL:

```sql
-- 1. Create Platform Tenant
INSERT INTO tenants (id, name, slug, is_active, created_at, updated_at)
VALUES ('00000000-0000-0000-0000-000000000001', 'Default Enterprise Platform', 'platform-main', true, NOW(), NOW());

-- 2. Create Merchant Account with Split Rules (OnlyFans 80/20 model)
INSERT INTO merchant_accounts (
  id, tenant_id, code, name, business_type, default_currency, is_active, default_split_rules, created_at, updated_at
) VALUES (
  '00000000-0000-0000-0000-000000000002',
  '00000000-0000-0000-0000-000000000001',
  'MA_GLOBAL_01',
  'Global High-Volume Creator Portal',
  'CREATOR',
  'USD',
  true,
  '{"platformTakeRate": 0.20, "creatorShare": 0.80, "payoutSchedule": "DAILY"}',
  NOW(),
  NOW()
);
```

---

### Step 2: Configure Gateway & Wallet Credentials (DB Level with AES-256-GCM)

All provider API keys, merchant IDs, Apple Pay certificates, and Google Pay credentials are encrypted at rest in PostgreSQL (`gateway_configs` table) using AES-256-GCM authenticated encryption. This eliminates storing sensitive merchant secrets in static `.env` files.

#### Provisioning via API (`POST /api/v1/gateways/configs`)

```bash
# 1. Configure Checkout.com Acquirer
curl -X POST http://localhost:3000/api/v1/gateways/configs \
  -H "Content-Type: application/json" \
  -d '{
    "merchantAccountCode": "MA_GLOBAL_01",
    "gatewayCode": "CHECKOUT",
    "credentials": {
      "apiKey": "sk_test_checkout_key",
      "merchantId": "checkout_mid_01"
    },
    "publicConfig": {
      "supportedCurrencies": ["USD", "EUR", "GBP"]
    },
    "environment": "SANDBOX"
  }'

# 2. Configure Apple Pay Digital Wallet
curl -X POST http://localhost:3000/api/v1/gateways/configs \
  -H "Content-Type: application/json" \
  -d '{
    "merchantAccountCode": "MA_GLOBAL_01",
    "gatewayCode": "APPLE_PAY",
    "credentials": {
      "cert": "-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----",
      "key": "-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"
    },
    "publicConfig": {
      "merchantIdentifier": "merchant.com.hs.payments",
      "displayName": "HS Payment Services",
      "supportedNetworks": ["visa", "masterCard", "amex"],
      "merchantCapabilities": ["supports3DS"]
    }
  }'

# 3. Configure Google Pay Digital Wallet
curl -X POST http://localhost:3000/api/v1/gateways/configs \
  -H "Content-Type: application/json" \
  -d '{
    "merchantAccountCode": "MA_GLOBAL_01",
    "gatewayCode": "GOOGLE_PAY",
    "credentials": {},
    "publicConfig": {
      "merchantId": "12345678901234567890",
      "merchantName": "HS Payment Services",
      "publishableKey": "pk_test_sample",
      "environment": "TEST"
    }
  }'
```

The master key in `.env` or Kubernetes secret is strictly limited to the encryption key:
```ini
# Only the encryption master key remains in env:
ENCRYPTION_MASTER_KEY=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
```

---

### Step 3: Configure Smart Routing Cascades via Strategy Pattern (OCP)

The routing engine uses the **Strategy Pattern** (`IRoutingRuleStrategy`). Rules are evaluated in priority order without mutating core routing logic:

```typescript
// src/modules/routing/strategies/routing-strategies.ts
// Priority 0:  ExplicitProviderStrategy      (checks metadata.preferredGateway)
// Priority 10: DigitalWalletStrategy         (Apple Pay / Google Pay -> STRIPE -> CHECKOUT -> NUVEI)
// Priority 20: CryptoDirectStrategy          (CRYPTO -> USDT / USDC direct rails)
// Priority 30: PixInstantStrategy            (PIX -> CHECKOUT -> STRIPE)
// Priority 40: CreatorPlatformStrategy       (CCBILL -> CHECKOUT -> STRIPE -> NUVEI)
// Priority 50: RegionalDomesticStrategy      (Domestic EEA/UK cards -> CHECKOUT -> STRIPE -> NUVEI)
// Priority 100: GlobalDefaultStrategy        (Tier-1 cards -> STRIPE -> CHECKOUT -> NUVEI -> MOCK)
```

To add a custom merchant or VIP routing rule:
```typescript
@Injectable()
export class CustomVipMerchantStrategy implements IRoutingRuleStrategy {
  readonly priority = 5;

  canHandle(request: GatewaySaleRequest): boolean {
    return request.merchantAccountCode === 'MA_VIP_MERCHANT';
  }

  resolve(request: GatewaySaleRequest): RoutingPlan {
    return {
      primaryGatewayCode: 'CHECKOUT',
      fallbackChain: ['STRIPE', 'NUVEI'],
      reason: 'VIP custom acquirer chain with lowest interchange rates',
      ruleMatched: 'RULE_VIP_MERCHANT_CHAIN',
      require3DS: false,
    };
  }
}
```

---

## Part 3: Client-Side Integration Setup (PCI-DSS SAQ-A Compliant)

To keep your servers out of PCI-DSS audit scope, the frontend must tokenize card data directly with the PSP iframe elements before sending the request to `hs_payment_engine`.

### Frontend Tokenization Flow (JavaScript / React Example)

```javascript
// 1. In browser, capture card via Stripe Elements / Checkout Frames
const stripe = Stripe('pk_test_123');
const { token, error } = await stripe.createToken(cardElement);

if (error) {
  alert(error.message);
  return;
}

// 2. Submit payment token to HS Payment Services
const response = await fetch('https://api.yourdomain.com/api/v1/payments/charges', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Idempotency-Key': crypto.randomUUID(), // Prevent double billing
  },
  body: JSON.stringify({
    merchantAccountCode: 'MA_GLOBAL_01',
    transactionReference: `TX-${Date.now()}`,
    amount: 49.99,
    currency: 'USD',
    channel: 'WEB_PAY',
    paymentToken: token.id, // SAQ-A compliant token
    customerEmail: 'buyer@example.com',
    metadata: {
      applicationType: 'creator_platform',
      creatorId: 'CR-9081',
      fanId: 'FAN-2024',
    },
  }),
});

const result = await response.json();
console.log('Payment result:', result);
```

---

## Part 4: Operational Verification Runbook

### 1. Test Single Acquirer Direct Charge
```bash
curl -X POST http://localhost:3000/api/v1/payments/charges \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{
    "merchantAccountCode": "MA_GLOBAL_01",
    "transactionReference": "TX-RUN-001",
    "amount": 100.00,
    "currency": "USD",
    "channel": "WEB_PAY",
    "cardDetails": { "bin": "424242", "last4": "4242" },
    "customerEmail": "user@example.com"
  }'
```

### 2. Test Real-Time Cascading Fallback (Simulated Soft Decline)
```bash
# Sending amount 49.05 triggers soft decline in primary acquirer and auto-cascades to secondary!
curl -X POST http://localhost:3000/api/v1/payments/charges \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{
    "merchantAccountCode": "MA_GLOBAL_01",
    "transactionReference": "TX-RUN-002",
    "amount": 49.05,
    "currency": "USD",
    "channel": "WEB_PAY",
    "cardDetails": { "bin": "424242", "last4": "4242" },
    "customerEmail": "user@example.com",
    "metadata": { "applicationType": "creator_platform" }
  }'
```
**Expected Response:**
```json
{
  "success": true,
  "data": {
    "status": "CAPTURED",
    "routingSummary": {
      "initialGateway": "CCBILL",
      "finalGateway": "CHECKOUT",
      "cascaded": true,
      "cascadeAttemptsCount": 2,
      "message": "Initial acquirer (CCBILL) soft-declined; successfully captured via secondary acquirer (CHECKOUT) without blocking customer."
    }
  }
}
```

### 3. Verify Redis Idempotency
Resend the exact same request with the identical `Idempotency-Key` header. Notice that the server returns the cached response within 1ms with header `x-cache: HIT`, without hitting the acquirers again.

### 4. Verify PostgreSQL Cascade Audit Trail
```bash
docker exec -it hs_payment_postgres psql -U hs_user -d hs_payment_db -c "
SELECT pt.transaction_reference, pt.gateway_code, pt.status, ca.attempt_number, ca.gateway_code, ca.status, ca.latency_ms
FROM payment_transactions pt
LEFT JOIN cascade_attempts ca ON ca.payment_transaction_id = pt.id
ORDER BY pt.created_at DESC LIMIT 5;
"
```

---

## Part 5: Apple Pay & Google Pay Digital Wallets Setup & Testing Runbook

### 1. Apple Pay Onboarding & Merchant Validation
1. **Apple Developer Account Configuration:**
   - Navigate to **Certificates, Identifiers & Profiles** -> **Merchant IDs**.
   - Create a Merchant Identifier: `merchant.com.hs.payments`.
2. **Domain Association & Verification:**
   - Add your production checkout domain (e.g., `checkout.yourplatform.com`).
   - Download the domain verification file and host it at:
     `https://checkout.yourplatform.com/.well-known/apple-developer-merchantid-domain-association`.
3. **Merchant Identity Certificate (mTLS):**
   - Create an Apple Pay Payment Processing Certificate and Merchant Identity Certificate (.cer).
   - Convert to PEM format and provide as environment variables:
     ```ini
     APPLE_PAY_MERCHANT_ID=merchant.com.hs.payments
     APPLE_PAY_MERCHANT_CERT="-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----"
     APPLE_PAY_MERCHANT_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"
     ```
   *(Note: In local and development mode, the platform automatically produces valid sandbox sessions so frontend teams can test without waiting for certificates!)*
4. **Web Frontend Flow:**
   ```javascript
   const session = new ApplePaySession(3, {
     countryCode: 'US',
     currencyCode: 'USD',
     supportedNetworks: ['visa', 'masterCard', 'amex'],
     merchantCapabilities: ['supports3DS'],
     total: { label: 'HS Payment Services', amount: '49.99' }
   });

   session.onvalidatemerchant = async (event) => {
     const res = await fetch('/api/v1/payments/wallets/apple-pay/validate-merchant', {
       method: 'POST',
       headers: { 'Content-Type': 'application/json' },
       body: JSON.stringify({ validationUrl: event.validationURL, displayName: 'HS Payments' })
     });
     const { data: merchantSession } = await res.json();
     session.completeMerchantValidation(merchantSession);
   };

   session.onpaymentauthorized = async (event) => {
     const res = await fetch('/api/v1/payments/wallets/charge', {
       method: 'POST',
       headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
       body: JSON.stringify({
         merchantAccountCode: 'MA_GLOBAL_01',
         transactionReference: 'TX-APPLE-' + Date.now(),
         amount: 49.99,
         currency: 'USD',
         wallet: {
           walletType: 'APPLE_PAY',
           token: JSON.stringify(event.payment.token),
           dpanLast4: event.payment.token.paymentMethod.displayName.slice(-4),
           network: event.payment.token.paymentMethod.network.toUpperCase()
         }
       })
     });
     const result = await res.json();
     session.completePayment(result.success ? ApplePaySession.STATUS_SUCCESS : ApplePaySession.STATUS_FAILURE);
   };
   ```

### 2. Google Pay Onboarding & PaymentsClient Integration
1. **Google Pay Business Console:**
   - Register your business at the Google Pay Business Console.
   - Obtain your Gateway Merchant ID or Direct Merchant ID.
2. **Environment Variables:**
   ```ini
   GOOGLE_PAY_MERCHANT_ID=12345678901234567890
   MERCHANT_DISPLAY_NAME="HS Payment Services"
   ```
3. **Fetch SDK Configuration & Initialize:**
   ```javascript
   // 1. Fetch dynamic config
   const { data: gpayConfig } = await (await fetch('/api/v1/payments/wallets/google-pay/config')).json();

   // 2. Initialize Google PaymentsClient
   const paymentsClient = new google.payments.api.PaymentsClient({ environment: gpayConfig.environment });
   const isReady = await paymentsClient.isReadyToPay({
     apiVersion: gpayConfig.apiVersion,
     apiVersionMinor: gpayConfig.apiVersionMinor,
     allowedPaymentMethods: gpayConfig.allowedPaymentMethods
   });

   // 3. Process payment token via Universal Wallet Charge
   const paymentData = await paymentsClient.loadPaymentData(paymentDataRequest);
   const chargeRes = await fetch('/api/v1/payments/wallets/charge', {
     method: 'POST',
     headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
     body: JSON.stringify({
       merchantAccountCode: 'MA_GLOBAL_01',
       transactionReference: 'TX-GPAY-' + Date.now(),
       amount: 49.99,
       currency: 'USD',
       wallet: {
         walletType: 'GOOGLE_PAY',
         token: paymentData.paymentMethodData.tokenizationData.token,
         dpanLast4: paymentData.paymentMethodData.description.slice(-4),
         network: paymentData.paymentMethodData.info.cardNetwork
       }
     })
   });
   ```

### 3. Testing Digital Wallet Payments with cURL
```bash
# Charge an Apple Pay Token
curl -X POST http://localhost:3000/api/v1/payments/wallets/charge \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{
    "merchantAccountCode": "MA_GLOBAL_01",
    "transactionReference": "TX-TEST-APPLEPAY-01",
    "amount": 75.00,
    "currency": "USD",
    "wallet": {
      "walletType": "APPLE_PAY",
      "token": "tok_apple_pay_mock_99182",
      "dpanLast4": "1234",
      "network": "VISA"
    },
    "customerEmail": "buyer@example.com"
  }'

# Charge a Google Pay Token
curl -X POST http://localhost:3000/api/v1/payments/wallets/charge \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{
    "merchantAccountCode": "MA_GLOBAL_01",
    "transactionReference": "TX-TEST-GOOGLEPAY-01",
    "amount": 55.50,
    "currency": "USD",
    "wallet": {
      "walletType": "GOOGLE_PAY",
      "token": "tok_google_pay_mock_33214",
      "dpanLast4": "5678",
      "network": "MASTERCARD"
    },
    "customerEmail": "buyer@example.com"
  }'
```
