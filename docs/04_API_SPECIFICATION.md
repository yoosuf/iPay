# 04 — Universal REST API Specification

## 1. REST API Design Standards

- **Base URL Prefix:** `/api/v1`
- **Content-Type:** `application/json`
- **Character Encoding:** UTF-8
- **Authentication:** `Authorization: Bearer <token>` or `X-API-Key: <key>`
- **Idempotency Header:** `Idempotency-Key: <uuid-v4>` (Mandatory for all state-changing payment and refund endpoints)
- **Correlation Header:** `X-Correlation-ID: <uuid-v4>` (Returned in all responses for end-to-end distributed tracing)

---

## 2. Universal Endpoint Inventory

### A. Universal Smart Payment / Charge (Any Channel)
| Method | Path | Description |
|---|---|---|
| `POST` | `/api/v1/payments/charges` | Primary omni-channel charge endpoint with Smart Routing & automatic Multi-Acquirer Cascading |

### B. Hosted Web Checkout & Ephemeral Sessions
| Method | Path | Description |
|---|---|---|
| `POST` | `/api/v1/checkout/sessions` | Initialize a hosted web pay / QR / APM checkout session |
| `GET`  | `/api/v1/checkout/sessions/:sessionId` | Retrieve checkout session status, customer selection, and outcome |
| `POST` | `/api/v1/checkout/sessions/:sessionId/expire` | Manually expire an open checkout session |

### C. Tokenized / Saved Card & 1-Click Payments (SaaS & Fans)
| Method | Path | Description |
|---|---|---|
| `POST`   | `/api/v1/payments/tokens/register` | Save a customer payment method and receive a reusable token (SAQ-A) |
| `POST`   | `/api/v1/payments/tokens/sale` | 1-click charge a saved customer payment token |
| `GET`    | `/api/v1/payments/tokens/customer/:customerReference` | List all saved payment methods and masked cards for customer |
| `DELETE` | `/api/v1/payments/tokens/:tokenId` | Permanently revoke a saved customer payment token |

### D. Card-Present Retail & Terminals (POS)
| Method | Path | Description |
|---|---|---|
| `POST` | `/api/v1/payments/terminals/pair` | Pair a physical POS terminal to a merchant account |
| `POST` | `/api/v1/payments/terminals/sale` | Push a card-present transaction prompt to a paired terminal |
| `POST` | `/api/v1/payments/terminals/cancel` | Abort an active terminal prompt |

### E. Refunds, Reversals & Voids
| Method | Path | Description |
|---|---|---|
| `POST` | `/api/v1/payments/refunds` | Process a full or partial refund against an existing transaction |
| `GET`  | `/api/v1/payments/refunds/:refundReference` | Retrieve status and breakdown of a refund |
| `POST` | `/api/v1/payments/void` | Cancel an uncaptured authorization before settlement |

### F. Digital Wallets (Apple Pay & Google Pay)
| Method | Path | Description |
|---|---|---|
| `POST` | `/api/v1/payments/wallets/apple-pay/validate-merchant` | Validates Apple Pay merchant session via Apple validation servers (mTLS) |
| `GET`  | `/api/v1/payments/wallets/apple-pay/config` | Retrieves Apple Pay SDK capabilities, merchant ID, and allowed networks |
| `GET`  | `/api/v1/payments/wallets/google-pay/config` | Retrieves Google Pay `PaymentsClient` tokenization specs, environment, and config |
| `POST` | `/api/v1/payments/wallets/charge` | Dedicated high-conversion Apple Pay & Google Pay charge endpoint with smart routing & cascading |

### G. Database-Level Gateway Providers & Credentials Management (AES-256-GCM)
| Method | Path | Description |
|---|---|---|
| `POST`   | `/api/v1/gateways/configs` | Securely stores and encrypts provider API keys, merchant IDs, and wallet certs in PostgreSQL (AES-256-GCM) |
| `GET`    | `/api/v1/gateways/configs/:merchantCode` | Lists active provider configurations for a merchant (secrets masked) |
| `GET`    | `/api/v1/gateways/configs/:merchantCode/:gatewayCode/public` | Retrieves public configuration for frontend checkout SDKs |
| `DELETE` | `/api/v1/gateways/configs/:merchantCode/:gatewayCode` | Disables a gateway provider for a merchant |

### H. Subscriptions & Recurring Billing Engine
| Method | Path | Description |
|---|---|---|
| `POST` | `/api/v1/subscriptions` | Create recurring subscription with tokenized payment method and automated dunning |
| `GET`  | `/api/v1/subscriptions/:id` | Retrieve subscription details, current status, and next billing date |
| `POST` | `/api/v1/subscriptions/:id/bill-now` | Manually trigger a subscription billing/renewal cycle |
| `POST` | `/api/v1/subscriptions/:id/cancel` | Cancel an active subscription |

### I. Double-Entry General Ledger, Commissions & Payouts
| Method | Path | Description |
|---|---|---|
| `GET`  | `/api/v1/ledger/accounts/:accountCode/balance` | Query real-time ledger balance and available payout funds for a creator or platform account |
| `POST` | `/api/v1/ledger/accounts/:accountCode/payouts` | Disburse available wallet balance to creator external destination rail (SEPA, LOCAL_BANK, CRYPTO_USDT, PAYPAL) |

### J. Disputes & Pre-Chargeback Defense (Ethoca / Verifi)
| Method | Path | Description |
|---|---|---|
| `POST` | `/api/v1/disputes/alerts` | Ingest real-time pre-chargeback alerts from Ethoca/Verifi for automatic deflection refunds |
| `POST` | `/api/v1/disputes/:id/evidence` | Submit compelling evidence (receipts, IP logs, 3DS tokens) for representment |
| `GET`  | `/api/v1/disputes/:ref` | Retrieve dispute status, claims, and resolution history by dispute reference |

### K. Inbound Payment Gateway Webhooks
| Method | Path | Description |
|---|---|---|
| `POST` | `/api/v1/webhooks/:gatewayCode` | Ingest and verify inbound webhooks from external acquirers (Stripe, Till, Checkout, Nuvei, CCBill, Pix) with raw HMAC |
| `POST` | `/api/v1/webhooks/inbound/test-verify` | Test endpoint to validate raw payload HMAC cryptographic signature against a shared secret |

### L. Observability, Metrics & Health Probes
| Method | Path | Description |
|---|---|---|
| `GET` | `/metrics` | Prometheus telemetry exposition (`Content-Type: text/plain; version=0.0.4; charset=utf-8`) |
| `GET` | `/health/live` | Kubernetes liveness probe (checks process uptime & PID) |
| `GET` | `/health/ready` | Kubernetes readiness probe (active PostgreSQL 16 & Redis 7 ping) |
| `GET` | `/docs` | Interactive OpenAPI 3.0 / Swagger UI documentation |

---

## 3. Universal Request & Response Schemas

### Example 1: Universal Smart Charge (`POST /api/v1/payments/charges`)

Suitable for any application: Creator Subscriptions, E-Commerce, SaaS, Digital Goods.

#### Request Headers
```http
POST /api/v1/payments/charges HTTP/1.1
Host: api.hs-payments.com
Authorization: Bearer eyJhbGciOi...
Idempotency-Key: 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d
X-Correlation-ID: a2c18d34-72e1-4c12-9c12-efb45281e194
Content-Type: application/json
```

#### Request Body
```json
{
  "merchantAccountCode": "MA_GLOBAL_01",
  "amount": 29.99,
  "currency": "USD",
  "channel": "TOKEN_PAY",
  "paymentToken": "tok_visa_4242_sec",
  "transactionReference": "TX-20261021-99882",
  "customerEmail": "alex.user@example.com",
  "customerReference": "CUST-9921",
  "description": "Premium Monthly Membership Subscription",
  "metadata": {
    "applicationType": "creator_platform",
    "creatorId": "CR-7819",
    "tier": "vip_access",
    "customBillingNote": "Monthly recurring"
  }
}
```

#### Success Response (`200 OK`)
Demonstrating real-time cascading and smart routing resolution:
```json
{
  "success": true,
  "data": {
    "transactionId": "7a3560b4-6a8b-4b13-9a4d-178b0213d2f9",
    "transactionReference": "TX-20261021-99882",
    "status": "CAPTURED",
    "amount": 29.99,
    "currency": "USD",
    "channel": "TOKEN_PAY",
    "gatewayCode": "NUVEI",
    "gatewayTransactionId": "NUV-99120481",
    "authorizationCode": "AUTH_819283",
    "cardSummary": {
      "brand": "VISA",
      "last4": "4242",
      "expMonth": "12",
      "expYear": "2028"
    },
    "routingSummary": {
      "initialGateway": "CHECKOUT",
      "cascaded": true,
      "cascadeAttempts": 2,
      "finalGateway": "NUVEI",
      "reason": "Initial gateway returned soft decline (05 Do Not Honor); successfully captured via secondary acquirer"
    },
    "completedAt": "2026-10-21T10:45:12.124Z"
  }
}
```

---

### Example 2: In-Person Retail Terminal Sale (`POST /api/v1/payments/terminals/sale`)

#### Request Body
```json
{
  "merchantAccountCode": "MA_STORE_AUSTIN",
  "terminalSerialNumber": "V240M-987654321",
  "amount": 45.50,
  "currency": "USD",
  "transactionReference": "POS-20261021-00123",
  "description": "Retail in-store checkout",
  "metadata": {
    "cashierId": "USR-401",
    "registerNumber": "REG-03",
    "receiptNumber": "REC-99812"
  }
}
```

---

### Example 3: Tokenization & 1-Click Pay (`POST /api/v1/payments/tokens/register` & `sale`)

#### Registration Request Body
```json
{
  "merchantAccountCode": "MA_GLOBAL_01",
  "customerReference": "cust_fan_9812",
  "cardDetails": {
    "cardNumber": "4242424242424242",
    "expMonth": "12",
    "expYear": "2028",
    "cvv": "123",
    "holderName": "Jane Doe"
  },
  "isDefault": true
}
```

#### Token Sale Request Body (`POST /api/v1/payments/tokens/sale`)
```json
{
  "merchantAccountCode": "MA_GLOBAL_01",
  "transactionReference": "TX-SUB-2026-009",
  "tokenId": "f81d4fae-7dec-11d0-a765-00a0c91e6bf6",
  "amount": 19.99,
  "currency": "USD",
  "customerEmail": "jane.doe@example.com"
}
```

---

### Example 4: Full or Partial Refund (`POST /api/v1/payments/refunds`)

#### Request Body
```json
{
  "transactionReference": "TX-20261021-88912",
  "refundReference": "REF-20261021-01",
  "amount": 25.00,
  "reason": "Customer return - defective item"
}
```

#### Response (200 OK)
```json
{
  "success": true,
  "data": {
    "refundReference": "REF-20261021-01",
    "transactionReference": "TX-20261021-88912",
    "amount": 25.00,
    "currency": "USD",
    "status": "SUCCESS",
    "gatewayRefundId": "re_3NsYqF2eZvKYlo2C0O",
    "newTransactionStatus": "PARTIALLY_REFUNDED",
    "remainingRefundableBalance": 74.99,
    "createdAt": "2026-10-21T11:00:00.000Z"
  }
}
```

---

### Example 5: Inbound PSP Webhook (`POST /api/v1/webhooks/:gatewayCode`)

#### Headers
```http
POST /api/v1/webhooks/STRIPE HTTP/1.1
Host: api.hs-payments.com
Content-Type: application/json
Stripe-Signature: t=1729510000,v1=5257a869e7ecebeda32affa62cdca3fa51cad7e77a0e56ff536d0ce8e108d8bd
```

#### Response (200 OK)
```json
{
  "success": true,
  "data": {
    "received": true,
    "gatewayCode": "STRIPE",
    "eventId": "evt_3NsYqF2eZvKYlo2C0O",
    "statusUpdated": true,
    "transactionReference": "TX-20261021-88912",
    "newStatus": "CAPTURED"
  }
}
```

---

### Example 6: Disburse Creator Payout (`POST /api/v1/ledger/accounts/:accountCode/payouts`)

#### Request Body
```json
{
  "amount": 150.00,
  "destinationRail": "CRYPTO_USDT"
}
```

#### Response (200 OK)
```json
{
  "success": true,
  "data": {
    "payoutId": "PAYOUT-1729510000-abc123",
    "remainingBalance": 850.00
  }
}
```

---

### Example 7: Prometheus Metrics Exposition (`GET /metrics`)

#### Response (200 OK - `Content-Type: text/plain; version=0.0.4; charset=utf-8`)
```text
# HELP hs_payment_transactions_total Total count of payment transactions processed by status, currency, and gateway
# TYPE hs_payment_transactions_total counter
hs_payment_transactions_total{status="CAPTURED",currency="USD",gateway="STRIPE"} 1420
hs_payment_transactions_total{status="DECLINED",currency="USD",gateway="CHECKOUT"} 34

# HELP hs_payment_volume_total Total captured transaction volume by currency and gateway
# TYPE hs_payment_volume_total counter
hs_payment_volume_total{currency="USD",gateway="STRIPE"} 142000.50
```

---

## 4. Standardized Error Envelope (RFC 7807 Problem Details)

All client or gateway errors return a consistent, standard envelope:

```json
{
  "type": "https://errors.hs-payments.com/INSUFFICIENT_FUNDS",
  "title": "Payment Declined",
  "status": 422,
  "detail": "The cardholder account has insufficient funds to complete this transaction.",
  "instance": "/api/v1/payments/charges",
  "code": "INSUFFICIENT_FUNDS",
  "correlationId": "a2c18d34-72e1-4c12-9c12-efb45281e194",
  "timestamp": "2026-10-21T10:45:13.001Z"
}
```

---

## 5. Distributed Idempotency Guarantees

When a client transmits `Idempotency-Key`:
1. **Acquire Atomic Redlock:** Key `idemp:lock:{tenantId}:{key}` stored in Redis with 10s TTL.
2. **Cache Check:** If `idemp:record:{tenantId}:{key}` exists:
   - Returns stored HTTP status code and response body verbatim with header `X-Idempotency-Replay: true`.
3. **Execution:** If key is not found, request is executed through the payment engine.
4. **Cache Storage:** Response is saved to `idemp:record:{tenantId}:{key}` with a 24-hour TTL, ensuring safe client retries without double-charging.
