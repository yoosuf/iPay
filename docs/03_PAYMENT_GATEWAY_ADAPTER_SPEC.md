# 03 — Payment Gateway Adapter Specification

## 1. Provider-Agnostic Adapter Pattern

To prevent coupling between core business workflows and vendor-specific payment APIs, all interactions with external PSPs (Payment Service Providers) flow through the **`IPaymentGatewayAdapter`** interface.

This architecture enables plug-and-play support for **any payment provider across any vertical**:
- **Global Tier-1 Acquirers:** Checkout.com, Nuvei, Stripe, Adyen
- **High-Risk & Creator Acquirers:** CCBill, Segpay, Verotel, Paxum
- **Card-Present Terminal Providers:** Till Payments, Verifone, Pax
- **Instant Bank & APM Rails:** Pix (Brazil), UPI (India), iDEAL (Netherlands), SEPA Instant (EU)
- **Crypto & Web3 Rails:** USDT (TRC-20, Polygon), USDC

```mermaid
classDiagram
    class IPaymentGatewayAdapter {
        <<interface>>
        +gatewayCode: GatewayCode
        +sale(req: GatewaySaleRequest): Promise~GatewayPaymentResult~
        +refund(req: GatewayRefundRequest): Promise~GatewayRefundResult~
        +tokenize(req: GatewayBaseRequest): Promise~GatewayPaymentResult~
        +verifyWebhook(headers: Record~string, string~, rawPayload: Buffer, secret: string): boolean
    }

    class StripeGatewayAdapter {
        +gatewayCode: "STRIPE"
    }

    class CheckoutGatewayAdapter {
        +gatewayCode: "CHECKOUT"
    }

    class NuveiGatewayAdapter {
        +gatewayCode: "NUVEI"
    }

    class CCBillGatewayAdapter {
        +gatewayCode: "CCBILL"
    }

    class TillGatewayAdapter {
        +gatewayCode: "TILL"
    }

    class PixGatewayAdapter {
        +gatewayCode: "PIX"
    }

    class CryptoGatewayAdapter {
        +gatewayCode: "CRYPTO"
    }

    class PayPalGatewayAdapter {
        +gatewayCode: "PAYPAL"
    }

    class MockGatewayAdapter {
        +gatewayCode: "MOCK"
    }

    IPaymentGatewayAdapter <|.. StripeGatewayAdapter
    IPaymentGatewayAdapter <|.. CheckoutGatewayAdapter
    IPaymentGatewayAdapter <|.. NuveiGatewayAdapter
    IPaymentGatewayAdapter <|.. CCBillGatewayAdapter
    IPaymentGatewayAdapter <|.. TillGatewayAdapter
    IPaymentGatewayAdapter <|.. PixGatewayAdapter
    IPaymentGatewayAdapter <|.. CryptoGatewayAdapter
    IPaymentGatewayAdapter <|.. PayPalGatewayAdapter
    IPaymentGatewayAdapter <|.. MockGatewayAdapter
```

---

## 2. Core Adapter Interface (TypeScript)

```typescript
export interface GatewayCredentials {
  apiKey?: string;
  apiSecret?: string;
  merchantId?: string;
  subAccountId?: string;
  terminalId?: string;
  webhookSecret?: string;
  isSandbox?: boolean;
  extraConfig?: Record<string, string>;
}

export interface GatewayBaseRequest {
  credentials: GatewayCredentials;
  transactionReference: string;
  amount: number; // Decimal (e.g. 49.99)
  currency: string; // ISO 4217 (USD, EUR) or CRYPTO (USDT, USDC)
  idempotencyKey?: string;
  metadata?: Record<string, unknown>; // Universal context
}

export interface GatewaySaleRequest extends GatewayBaseRequest {
  channel: 'CARD_PRESENT' | 'WEB_PAY' | 'TOKEN_PAY' | 'QR' | 'APM_INSTANT' | 'CRYPTO';
  
  // Card-Present POS
  terminalSerialNumber?: string;

  // Stored Token Pay (SaaS, 1-Click Fans, Recurring)
  paymentToken?: string;

  // Customer Contact & Billing
  customerEmail?: string;
  customerReference?: string;
  billingAddress?: {
    street?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    countryCode?: string; // ISO 3166-1 alpha-2
  };

  // Card details if using hosted fields / PCI-compliant proxy
  cardDetails?: {
    encryptedToken?: string;
    bin?: string;
    last4?: string;
    expMonth?: string;
    expYear?: string;
  };
}

export interface GatewayPaymentResult {
  success: boolean;
  status: 'CAPTURED' | 'AUTHORIZED' | 'PENDING' | 'DECLINED' | 'ERROR';
  gatewayTransactionId?: string;
  gatewayAuthCode?: string;
  rawResponseCode?: string;
  rawResponseMessage?: string;
  normalizedErrorCode?: NormalizedErrorCode;
  normalizedErrorMessage?: string;
  isCascadable?: boolean;
  cardDetails?: {
    brand: string;
    last4: string;
    expMonth: string;
    expYear: string;
  };
  checkoutUrl?: string; // For hosted web pay or 3DS challenge redirect
  depositDetails?: { // For Crypto / Pix
    qrCodeUrl?: string;
    addressOrPixKey?: string;
    expiresAt?: Date;
  };
  rawPayload?: Record<string, unknown>;
}

export interface GatewayRefundRequest extends GatewayBaseRequest {
  originalGatewayTransactionId: string;
  refundReference: string;
  reason?: string;
}

export interface GatewayRefundResult {
  success: boolean;
  gatewayRefundId?: string;
  status: 'SUCCESS' | 'PENDING' | 'FAILED';
  normalizedErrorCode?: NormalizedErrorCode;
  normalizedErrorMessage?: string;
  rawPayload?: Record<string, unknown>;
}

export interface IPaymentGatewayAdapter {
  readonly gatewayCode: GatewayCode;
  sale(request: GatewaySaleRequest): Promise<GatewayPaymentResult>;
  refund(request: GatewayRefundRequest): Promise<GatewayRefundResult>;
  tokenize?(request: GatewayBaseRequest & { cardDetails: CardDetailsInput }): Promise<GatewayPaymentResult>;
  verifyWebhook?(headers: Record<string, string>, rawBody: Buffer, secret: string): boolean;
}
```

---

## 3. Normalized Error Codes & Cascading Decisions

Different gateways return vendor-specific decline codes (e.g. Stripe `do_not_honor`, Nuvei `05`, Checkout.com `20005`, CCBill `declined_generic`). The adapter normalizes these into standard domain error codes and flags whether the error is eligible for real-time cascading:

| Normalized Error Code | Meaning | User / Cascade Action |
|---|---|---|
| `DO_NOT_HONOR` | Generic decline from issuing bank | **Eligible for Cascade** to secondary acquirer |
| `GATEWAY_TIMEOUT` | External PSP timed out without response | **Eligible for Cascade** to secondary acquirer |
| `GATEWAY_UNAVAILABLE` | External PSP returning HTTP 5xx / outage | **Eligible for Cascade** (trips Circuit Breaker) |
| `INSUFFICIENT_FUNDS` | Not enough credit/balance on card | Prompt customer or attempt secondary micro-auth |
| `CARD_EXPIRED` | Card has expired | Hard decline; prompt customer for updated card |
| `INVALID_CARD_NUMBER` | Card number Luhn check or range invalid | Hard decline; do not cascade |
| `INVALID_CVV` | CVV / CVC check failed | Hard decline; do not cascade |
| `FRAUD_SUSPECTED` | High risk / blocklist match | Hard decline; halt cascade to protect MID reputation |
| `TERMINAL_BUSY` | POS hardware terminal busy | Retry prompt after completion |
| `TERMINAL_OFFLINE` | POS terminal disconnected | Check connectivity |

---

## 4. Universal Adapter Factory

```typescript
@Injectable()
export class PaymentGatewayFactory {
  private readonly logger = new Logger(PaymentGatewayFactory.name);
  private readonly adapters = new Map<string, IPaymentGatewayAdapter>();

  constructor(
    mockAdapter: MockGatewayAdapter,
    stripeAdapter: StripeGatewayAdapter,
    paypalAdapter: PayPalGatewayAdapter,
    checkoutAdapter: CheckoutGatewayAdapter,
    nuveiAdapter: NuveiGatewayAdapter,
    ccbillAdapter: CCBillGatewayAdapter,
    pixAdapter: PixGatewayAdapter,
    cryptoAdapter: CryptoGatewayAdapter,
    tillAdapter?: TillGatewayAdapter,
  ) {
    this.registerAdapter(mockAdapter);
    this.registerAdapter(stripeAdapter);
    this.registerAdapter(paypalAdapter);
    this.registerAdapter(checkoutAdapter);
    this.registerAdapter(nuveiAdapter);
    this.registerAdapter(ccbillAdapter);
    this.registerAdapter(pixAdapter);
    this.registerAdapter(cryptoAdapter);
    if (tillAdapter) {
      this.registerAdapter(tillAdapter);
    }
  }

  registerAdapter(adapter: IPaymentGatewayAdapter): void {
    const code = adapter.gatewayCode.toUpperCase();
    this.adapters.set(code, adapter);
    this.logger.log(`🔌 Payment Gateway registered: [${code}]`);
  }

  registerDynamicProvider(gatewayCode: GatewayCode, config: { endpoint?: string; supportedCurrencies?: string[] } = {}): IPaymentGatewayAdapter {
    const adapter = new DynamicConfigurableGatewayAdapter(gatewayCode, config);
    this.registerAdapter(adapter);
    return adapter;
  }

  getAdapter(gatewayCode: string): IPaymentGatewayAdapter {
    const adapter = this.adapters.get(gatewayCode.toUpperCase());
    if (!adapter) {
      throw new BadRequestException(`Payment gateway [${gatewayCode}] is not configured or supported.`);
    }
    return adapter;
  }
}
```

---

## 5. Webhook Signature Verification Strategy Pattern (OCP)

Each payment gateway signs inbound event webhooks differently. The engine enforces the **Open-Closed Principle (OCP)** using pluggable verification strategies:

```mermaid
flowchart TD
    INBOUND["Inbound Webhook Request<br/>(POST /api/v1/webhooks/:gatewayCode)"] --> REGISTRY["WebhookVerifierRegistry<br/>(Strategy Selector)"]
    
    REGISTRY -->|gatewayCode = 'STRIPE'| STRIPE_STRAT["StripeWebhookVerificationStrategy<br/>- Checks 'stripe-signature'<br/>- Replay attack window <= 300s<br/>- HMAC-SHA256(timestamp.payload)"]
    REGISTRY -->|gatewayCode = 'CHECKOUT'| CKO_STRAT["CheckoutWebhookVerificationStrategy<br/>- Checks 'cko-signature'<br/>- HMAC-SHA256(rawBody)"]
    REGISTRY -->|gatewayCode = 'TILL'| TILL_STRAT["TillWebhookVerificationStrategy<br/>- Checks 'x-till-signature'<br/>- HMAC-SHA256(rawBody)"]
    REGISTRY -->|Other / Generic| STD_STRAT["StandardHmacWebhookVerificationStrategy<br/>- Timing-safe crypto comparison"]
```

### Verification Security Matrix
| Provider | Header | Hash Algorithm | Replay Window | Timing-Safe Comparison |
| :--- | :--- | :--- | :--- | :--- |
| **Stripe** | `stripe-signature` (`t=...,v1=...`) | HMAC-SHA256 | Strict 300 seconds | `crypto.timingSafeEqual` |
| **Checkout.com** | `cko-signature` | HMAC-SHA256 | Session Bound | `crypto.timingSafeEqual` |
| **Till Payments** | `x-till-signature` | HMAC-SHA256 | Terminal Bound | `crypto.timingSafeEqual` |
| **Standard / Fallback**| `x-webhook-signature` | HMAC-SHA256 | Timestamp Header | `crypto.timingSafeEqual` |

