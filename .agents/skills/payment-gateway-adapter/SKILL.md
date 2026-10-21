---
name: payment-gateway-adapter
description: >-
  Develops, tests, and validates pluggable payment gateway adapters adhering to
  the IPaymentGatewayAdapter interface (Till, Payrix, Stripe, Mock). Use when
  implementing new payment providers, normalizing gateway errors, or mocking
  gateway responses for offline testing.
---

# Payment Gateway Adapter Skill

## Purpose
This skill guides agents in implementing and testing payment gateway adapters behind the normalized `IPaymentGatewayAdapter` port. This decouples our core orchestration engine from third-party PSP idiosyncrasies.

---

## 1. The Gateway Adapter Contract

All gateway adapters must implement `IPaymentGatewayAdapter` located in `src/modules/gateways/interfaces/payment-gateway-adapter.interface.ts`:

```typescript
export interface IPaymentGatewayAdapter {
  readonly gatewayCode: string; // e.g. 'TILL', 'PAYRIX', 'STRIPE', 'MOCK'

  authorize(req: GatewayAuthorizeRequest): Promise<GatewayPaymentResult>;
  capture(req: GatewayCaptureRequest): Promise<GatewayPaymentResult>;
  sale(req: GatewaySaleRequest): Promise<GatewayPaymentResult>;
  refund(req: GatewayRefundRequest): Promise<GatewayRefundResult>;
  void(req: GatewayVoidRequest): Promise<GatewayVoidResult>;
  tokenize(req: GatewayTokenizeRequest): Promise<GatewayTokenizeResult>;
  initHostedCheckout(req: GatewayCheckoutInitRequest): Promise<GatewayCheckoutInitResult>;
  
  verifyWebhook(headers: Record<string, string>, rawPayload: Buffer, webhookSecret: string): WebhookVerificationResult;
  parseWebhookEvent(rawPayload: Buffer): NormalizedWebhookEvent;
}
```

---

## 2. Standardized Request & Result DTOs

### GatewayPaymentResult
```typescript
export interface GatewayPaymentResult {
  success: boolean;
  status: 'CAPTURED' | 'AUTHORIZED' | 'PENDING' | 'DECLINED' | 'ERROR';
  gatewayTransactionId?: string;
  gatewayAuthCode?: string;
  rawResponseCode?: string;
  rawResponseMessage?: string;
  normalizedErrorCode?: NormalizedErrorCode;
  normalizedErrorMessage?: string;
  cardDetails?: {
    brand: string;
    last4: string;
    expMonth: string;
    expYear: string;
  };
  metadata?: Record<string, unknown>;
}
```

### Standard Normalized Error Codes
Adapters must catch provider-specific errors and normalize them into `NormalizedErrorCode`:
```typescript
export enum NormalizedErrorCode {
  CARD_DECLINED = 'CARD_DECLINED',
  INSUFFICIENT_FUNDS = 'INSUFFICIENT_FUNDS',
  EXPIRED_CARD = 'EXPIRED_CARD',
  INVALID_CARD_NUMBER = 'INVALID_CARD_NUMBER',
  INVALID_CVV = 'INVALID_CVV',
  TRANSACTION_LIMIT_EXCEEDED = 'TRANSACTION_LIMIT_EXCEEDED',
  GATEWAY_TIMEOUT = 'GATEWAY_TIMEOUT',
  GATEWAY_UNAVAILABLE = 'GATEWAY_UNAVAILABLE',
  FRAUD_SUSPECTED = 'FRAUD_SUSPECTED',
  TERMINAL_UNREACHABLE = 'TERMINAL_UNREACHABLE',
  TERMINAL_BUSY = 'TERMINAL_BUSY',
  AUTHENTICATION_REQUIRED = 'AUTHENTICATION_REQUIRED',
  DUPLICATE_TRANSACTION = 'DUPLICATE_TRANSACTION',
  CONFIGURATION_ERROR = 'CONFIGURATION_ERROR',
  UNKNOWN_ERROR = 'UNKNOWN_ERROR',
}
```

---

## 3. Provider Mapping Matrix

| Provider | Gateway Code | Primary Channel | Key APIs / Specs |
|---|---|---|---|
| **Mock** | `MOCK` | All | In-memory deterministic responses for testing (amounts ending in .00 succeed, .99 decline, etc.) |
| **Till Payments** | `TILL` | `CARD_PRESENT` (Terminal) | Cloud POS terminal pairing & push payment `/v2/terminal/transaction` |
| **Payrix** | `PAYRIX` | `TOKEN_PAY` / Web | `/txns` API, Merchant boarding & tokenized recurring billing |
| **Stripe** | `STRIPE` | `WEB_PAY` | PaymentIntents API, Checkout Sessions, Hosted Fields |

---

## 4. Factory Resolution Pattern

Implement the `PaymentGatewayFactory` in `src/modules/gateways/factory/payment-gateway.factory.ts`:
```typescript
@Injectable()
export class PaymentGatewayFactory {
  constructor(
    private readonly tillAdapter: TillGatewayAdapter,
    private readonly payrixAdapter: PayrixGatewayAdapter,
    private readonly stripeAdapter: StripeGatewayAdapter,
    private readonly mockAdapter: MockGatewayAdapter,
  ) {}

  getAdapter(gatewayCode: string): IPaymentGatewayAdapter {
    switch (gatewayCode.toUpperCase()) {
      case 'TILL': return this.tillAdapter;
      case 'PAYRIX': return this.payrixAdapter;
      case 'STRIPE': return this.stripeAdapter;
      case 'MOCK': return this.mockAdapter;
      default:
        throw new BadRequestException(`Unsupported payment gateway: ${gatewayCode}`);
    }
  }
}
```

---

## 5. Development & Testing Workflow

When adding or modifying an adapter:
1. **Always verify against `MockGatewayAdapter` first** to ensure all interface methods are implemented and unit tests pass without internet access.
2. **Never log raw card details or secrets.** Use Pino redaction.
3. **Write parameterized contract tests** ensuring each method returns properly typed `GatewayPaymentResult` or `GatewayRefundResult` under both success and error conditions.
