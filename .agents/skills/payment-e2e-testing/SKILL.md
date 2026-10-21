---
name: payment-e2e-testing
description: >-
  Executes and verifies end-to-end payment flows, testcontainers (PostgreSQL +
  Redis), mock gateway scenarios, and concurrent race-condition simulations.
  Use when writing e2e tests, integration tests, or stress-testing idempotency.
---

# Payment End-to-End Testing Skill

## Purpose
Financial transactions demand comprehensive end-to-end testing with zero flakiness. This skill instructs agents on how to construct realistic test suites using Testcontainers (or Docker Compose), mock payment adapters, and concurrency harnesses.

---

## 1. Test Architecture & Directory Layout

```text
test/
├── unit/
│   ├── domain/               # State machine transitions, value objects
│   └── adapters/             # Error normalization tests, HMAC verifications
├── integration/
│   ├── idempotency.spec.ts   # Redis Redlock distributed lock tests
│   ├── encryption.spec.ts    # AES-256-GCM roundtrip tests
│   └── webhooks.spec.ts      # Webhook ingestion and signature rejection
└── e2e/
    ├── terminal-sale.e2e.ts  # Full terminal card-present flow
    ├── web-checkout.e2e.ts   # Hosted session initialization and completion
    ├── tokenization.e2e.ts   # Card token registration and token-pay
    └── refunds.e2e.ts        # Full and partial refund validations
```

---

## 2. Mock Gateway Adapter Determinism

When running tests offline, configure the `MockGatewayAdapter` to behave deterministically based on input parameters:
- **Amount ending in `.00` (e.g. `10.00`):** Immediate `CAPTURED` success.
- **Amount ending in `.51` (e.g. `10.51`):** `DECLINED` with `INSUFFICIENT_FUNDS`.
- **Amount ending in `.54` (e.g. `10.54`):** `DECLINED` with `EXPIRED_CARD`.
- **Amount ending in `.99` (e.g. `10.99`):** `ERROR` with `GATEWAY_TIMEOUT`.
- **Terminal serial `BUSY_TERM`:** Return `TERMINAL_BUSY`.

---

## 3. Idempotency Concurrency Test Harness

Verify that concurrent requests with the same `Idempotency-Key` never trigger double charges:

```typescript
it('should reject concurrent requests with the same idempotency key with 409 Conflict', async () => {
  const idempotencyKey = uuidv4();
  const payload = {
    merchantAccountCode: 'MA_TEST_01',
    terminalSerialNumber: 'TERM-001',
    amount: 50.00,
    currency: 'USD',
    transactionReference: `TX-${Date.now()}`,
  };

  const [req1, req2] = await Promise.all([
    request(app.getHttpServer())
      .post('/api/v1/payments/terminals/sale')
      .set('Idempotency-Key', idempotencyKey)
      .send(payload),
    request(app.getHttpServer())
      .post('/api/v1/payments/terminals/sale')
      .set('Idempotency-Key', idempotencyKey)
      .send(payload),
  ]);

  const statuses = [req1.status, req2.status].sort();
  expect(statuses).toEqual([200, 409]); // One succeeds, one rejected concurrently
});
```

---

## 4. Over-Refund Prevention Test

Verify that a merchant cannot refund more than the original captured amount:

```typescript
it('should reject partial refunds exceeding remaining capturable balance', async () => {
  // Original transaction: $100.00
  // First refund: $60.00 (Success)
  // Second refund: $50.00 (Must fail with 422 Unprocessable Entity - $60 + $50 > $100)
});
```

---

## 5. Automated Verification Checklist

Before marking any phase or feature complete:
1. `npm run test` — All unit tests pass (>90% domain coverage).
2. `npm run test:e2e` — All end-to-end user journeys pass against local or containerized Postgres + Redis.
3. `npm run lint` — Zero ESLint or TypeScript compiler errors (`tsc --noEmit`).
