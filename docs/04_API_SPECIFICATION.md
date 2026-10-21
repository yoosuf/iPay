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
| `GET` | `/api/v1/payments/charges/:reference` | Query real-time status, cascade history, and acquirer receipt |

### B. Hosted Web Checkout & Ephemeral Sessions
| Method | Path | Description |
|---|---|---|
| `POST` | `/api/v1/payments/checkout/sessions` | Initialize a hosted web pay / QR / APM checkout session |
| `GET` | `/api/v1/payments/checkout/sessions/:sessionId` | Retrieve checkout session status, customer selection, and outcome |
| `POST` | `/api/v1/payments/checkout/sessions/:sessionId/expire` | Manually expire an open session |

### C. Tokenized / Saved Card & 1-Click Payments (SaaS & Fans)
| Method | Path | Description |
|---|---|---|
| `POST` | `/api/v1/payments/tokens/register` | Save a customer payment method and receive a reusable token |
| `POST` | `/api/v1/payments/tokens/sale` | 1-click charge a saved customer payment token |
| `DELETE`| `/api/v1/payments/tokens/:tokenId` | Revoke a saved customer payment token |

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
| `GET` | `/api/v1/payments/refunds/:refundReference` | Retrieve status and breakdown of a refund |
| `POST` | `/api/v1/payments/charges/:reference/void` | Cancel an uncaptured authorization |

### F. Inbound Gateway Webhooks
| Method | Path | Description |
|---|---|---|
| `POST` | `/api/v1/webhooks/:gatewayCode` | Ingest and verify inbound webhooks from any external PSP |

---

## 3. Universal Request & Response Schemas

### Example 1: Universal Smart Charge (`POST /api/v1/payments/charges`)

Suitable for any application: Creator Subscriptions, E-Commerce, SaaS, Digital Goods.

#### Request Headers
```http
POST /api/v1/payments/charges HTTP/1.1
Host: api.opuspay.com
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

## 4. Standardized Error Envelope (RFC 7807 Problem Details)

All client or gateway errors return a consistent, standard envelope:

```json
{
  "type": "https://errors.opuspay.com/INSUFFICIENT_FUNDS",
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
