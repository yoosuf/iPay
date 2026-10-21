# 04 — API Specification

## 1. REST API Design Standards

- **Base URL Prefix:** `/api/v1`
- **Content-Type:** `application/json`
- **Character Encoding:** UTF-8
- **Authentication:** `Authorization: Bearer <token>` or `X-API-Key: <key>`
- **Idempotency Header:** `Idempotency-Key: <uuid-v4>` (Mandatory for all state-changing payment/refund requests)
- **Correlation Header:** `X-Correlation-ID: <uuid-v4>` (Returned in all responses for log tracing)

---

## 2. Endpoint Inventory

### A. Card-Present Payments (POS & Terminal)
| Method | Path | Description |
|---|---|---|
| `POST` | `/api/v1/payments/terminals/pair` | Pair a physical POS terminal to a merchant account |
| `POST` | `/api/v1/payments/terminals/sale` | Push a card-present transaction to a paired terminal |
| `POST` | `/api/v1/payments/terminals/cancel` | Abort an active terminal prompt |

### B. Hosted Web Payments & Checkout Sessions
| Method | Path | Description |
|---|---|---|
| `POST` | `/api/v1/payments/checkout/sessions` | Initialize a hosted web pay / QR checkout session |
| `GET` | `/api/v1/payments/checkout/sessions/:sessionId` | Retrieve checkout session status and outcome |
| `POST` | `/api/v1/payments/checkout/sessions/:sessionId/expire`| Manually expire an open checkout session |

### C. Tokenized / Saved Card Payments
| Method | Path | Description |
|---|---|---|
| `POST` | `/api/v1/payments/tokens/register` | Save a customer payment method and receive a reusable token |
| `POST` | `/api/v1/payments/tokens/sale` | Charge a previously saved token |
| `DELETE`| `/api/v1/payments/tokens/:tokenId` | Revoke a saved customer payment token |

### D. Refunds & Reversals
| Method | Path | Description |
|---|---|---|
| `POST` | `/api/v1/payments/refunds` | Process a full or partial refund against an existing transaction |
| `GET` | `/api/v1/payments/refunds/:refundReference` | Retrieve status of a refund |

### E. Transaction Inspection & Webhooks
| Method | Path | Description |
|---|---|---|
| `GET` | `/api/v1/payments/transactions/:reference` | Query transaction state and gateway receipt |
| `POST` | `/api/v1/webhooks/:gatewayCode` | Ingest inbound webhooks from external PSPs |

---

## 3. Request & Response Schemas

### Example: Card-Present Terminal Sale (`POST /api/v1/payments/terminals/sale`)

#### Request Headers
```http
POST /api/v1/payments/terminals/sale HTTP/1.1
Host: api.opuspay.com
Authorization: Bearer eyJhbGciOi...
Idempotency-Key: 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d
X-Correlation-ID: a2c18d34-72e1-4c12-9c12-efb45281e194
Content-Type: application/json
```

#### Request Body
```json
{
  "merchantAccountCode": "MA_AUSTIN_01",
  "terminalSerialNumber": "V240M-987654321",
  "amount": 45.50,
  "currency": "USD",
  "transactionReference": "TX-20261021-00123",
  "description": "Cemetery plot maintenance service",
  "metadata": {
    "bookingId": "BK-99812",
    "operatorId": "USR-401"
  }
}
```

#### Success Response (`200 OK`)
```json
{
  "success": true,
  "data": {
    "transactionId": "7a3560b4-6a8b-4b13-9a4d-178b0213d2f9",
    "transactionReference": "TX-20261021-00123",
    "status": "CAPTURED",
    "amount": 45.50,
    "currency": "USD",
    "channel": "CARD_PRESENT",
    "gatewayCode": "TILL",
    "gatewayTransactionId": "TL-99120481",
    "authorizationCode": "AUTH_819283",
    "cardSummary": {
      "brand": "VISA",
      "last4": "4242",
      "expMonth": "12",
      "expYear": "2028"
    },
    "completedAt": "2026-10-21T10:45:12.124Z"
  }
}
```

---

## 4. Standardized Error Envelope (RFC 7807 Problem Details)

All client or gateway errors return a consistent envelope:

```json
{
  "type": "https://errors.opuspay.com/INSUFFICIENT_FUNDS",
  "title": "Payment Declined",
  "status": 422,
  "detail": "The cardholder account has insufficient funds to complete this transaction.",
  "instance": "/api/v1/payments/terminals/sale",
  "code": "INSUFFICIENT_FUNDS",
  "correlationId": "a2c18d34-72e1-4c12-9c12-efb45281e194",
  "timestamp": "2026-10-21T10:45:13.001Z"
}
```

---

## 5. Idempotency Guarantees

When a client transmits `Idempotency-Key`:
1. **Acquire Atomic Lock:** Key `idemp:lock:{tenantId}:{key}` stored in Redis with 30s TTL.
2. **Cache Check:** If `idemp:record:{tenantId}:{key}` exists:
   - Returns cached HTTP status code and response body verbatim.
3. **Execution:** If key is not found, request is executed.
4. **Cache Storage:** Response is saved to `idemp:record:{tenantId}:{key}` with a 24-hour TTL, ensuring safe client retries without double-charging.
