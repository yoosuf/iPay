# 03 — Payment Gateway Adapter Specification

## 1. Provider-Agnostic Adapter Pattern

To prevent tight coupling between core business workflows and vendor-specific payment APIs, all interactions with external PSPs (Payment Service Providers) flow through the **`IPaymentGatewayAdapter`** interface.

```mermaid
classDiagram
    class IPaymentGatewayAdapter {
        <<interface>>
        +gatewayCode: string
        +authorize(req: GatewayAuthorizeRequest): Promise~GatewayPaymentResult~
        +capture(req: GatewayCaptureRequest): Promise~GatewayPaymentResult~
        +sale(req: GatewaySaleRequest): Promise~GatewayPaymentResult~
        +refund(req: GatewayRefundRequest): Promise~GatewayRefundResult~
        +void(req: GatewayVoidRequest): Promise~GatewayVoidResult~
        +tokenize(req: GatewayTokenizeRequest): Promise~GatewayTokenizeResult~
        +initHostedCheckout(req: GatewayCheckoutInitRequest): Promise~GatewayCheckoutInitResult~
        +verifyWebhook(headers: Record~string, string~, rawPayload: Buffer): WebhookVerificationResult
        +parseWebhookEvent(rawPayload: Buffer): NormalizedWebhookEvent
    }

    class TillGatewayAdapter {
        +gatewayCode: "TILL"
        +sale()
        +refund()
        +devicePay()
    }

    class PayrixGatewayAdapter {
        +gatewayCode: "PAYRIX"
        +sale()
        +refund()
        +tokenize()
    }

    class StripeGatewayAdapter {
        +gatewayCode: "STRIPE"
        +sale()
        +refund()
        +initHostedCheckout()
    }

    class MockGatewayAdapter {
        +gatewayCode: "MOCK"
        +sale()
        +refund()
    }

    IPaymentGatewayAdapter <|.. TillGatewayAdapter
    IPaymentGatewayAdapter <|.. PayrixGatewayAdapter
    IPaymentGatewayAdapter <|.. StripeGatewayAdapter
    IPaymentGatewayAdapter <|.. MockGatewayAdapter
```

---

## 2. Core Adapter Interface (TypeScript)

```typescript
export interface GatewayCredentials {
  apiKey?: string;
  apiSecret?: string;
  merchantId?: string;
  terminalId?: string;
  webhookSecret?: string;
  isSandbox?: boolean;
}

export interface GatewayBaseRequest {
  credentials: GatewayCredentials;
  transactionReference: string;
  amount: number; // Decimal (e.g. 100.50)
  currency: string; // ISO 4217 (e.g. 'USD', 'AUD', 'GBP')
  idempotencyKey?: string;
  metadata?: Record<string, unknown>;
}

export interface GatewaySaleRequest extends GatewayBaseRequest {
  channel: 'CARD_PRESENT' | 'WEB_PAY' | 'TOKEN_PAY';
  // If CARD_PRESENT
  terminalSerialNumber?: string;
  // If TOKEN_PAY
  paymentToken?: string;
  // Customer info
  customerEmail?: string;
  billingAddress?: AddressDTO;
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
  cardDetails?: {
    brand: string;
    last4: string;
    expMonth: string;
    expYear: string;
  };
  rawPayload: Record<string, unknown>;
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
  rawPayload: Record<string, unknown>;
}

export interface IPaymentGatewayAdapter {
  readonly gatewayCode: string;

  sale(request: GatewaySaleRequest): Promise<GatewayPaymentResult>;
  authorize?(request: GatewayBaseRequest): Promise<GatewayPaymentResult>;
  capture?(request: GatewayBaseRequest & { gatewayTransactionId: string }): Promise<GatewayPaymentResult>;
  refund(request: GatewayRefundRequest): Promise<GatewayRefundResult>;
  void?(request: GatewayBaseRequest & { gatewayTransactionId: string }): Promise<GatewayPaymentResult>;

  verifyWebhook(headers: Record<string, string>, rawBody: Buffer, secret: string): boolean;
  parseWebhookEvent(rawBody: Buffer): NormalizedWebhookEvent;
}
```

---

## 3. Normalized Error Codes

Different gateways return vendor-specific decline codes (e.g., Till: `"51"`, Payrix: `"decline_insufficient_funds"`, Stripe: `"insufficient_funds"`). The adapter normalizes these into standard domain error codes:

| Normalized Error Code | Meaning | User Action |
|---|---|---|
| `INSUFFICIENT_FUNDS` | Not enough credit/balance on card | Prompt customer for alternative card |
| `CARD_EXPIRED` | Card has expired | Prompt customer for updated card |
| `INVALID_CVV` | CVV / CVC check failed | Re-enter security code |
| `SUSPECTED_FRAUD` | Card blocked or fraud score triggered | Contact issuing bank |
| `DO_NOT_HONOR` | Generic decline from issuing bank | Customer to contact issuing bank |
| `TERMINAL_OFFLINE` | Physical POS terminal disconnected | Check Wi-Fi/Ethernet connectivity |
| `TERMINAL_BUSY` | Terminal currently handling another sale | Retry after completion |
| `GATEWAY_TIMEOUT` | External PSP timed out without response | Safe to retry with same Idempotency-Key |
| `INVALID_CREDENTIALS` | Merchant API keys invalid/revoked | Review merchant gateway configuration |

---

## 4. Adapter Factory & Routing Strategy

```typescript
@Injectable()
export class PaymentGatewayFactory {
  private readonly adapters = new Map<string, IPaymentGatewayAdapter>();

  constructor(
    tillAdapter: TillGatewayAdapter,
    payrixAdapter: PayrixGatewayAdapter,
    stripeAdapter: StripeGatewayAdapter,
    mockAdapter: MockGatewayAdapter,
  ) {
    this.register(tillAdapter);
    this.register(payrixAdapter);
    this.register(stripeAdapter);
    this.register(mockAdapter);
  }

  private register(adapter: IPaymentGatewayAdapter): void {
    this.adapters.set(adapter.gatewayCode.toUpperCase(), adapter);
  }

  getAdapter(gatewayCode: string): IPaymentGatewayAdapter {
    const adapter = this.adapters.get(gatewayCode.toUpperCase());
    if (!adapter) {
      throw new UnsupportedGatewayException(`Gateway ${gatewayCode} is not supported.`);
    }
    return adapter;
  }
}
```
