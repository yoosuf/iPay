---
name: payment-idempotency-and-state
description: >-
  Designs and implements distributed idempotency, Redis Redlock concurrency
  locks, and transaction finite state machine transitions. Use when handling
  payment authorizations, captures, race conditions, or preventing double-charges.
---

# Payment Idempotency & State Machine Skill

## Purpose
In a high-throughput financial microservice, concurrent requests or network retries must **never** result in double-charging a customer or inconsistent ledger states. This skill instructs agents on how to construct and verify the distributed locking and transaction lifecycle state machines.

---

## 1. Transaction Finite State Machine (FSM)

Transactions follow a strict deterministic lifecycle:

```mermaid
stateDiagram-v2
    [*] --> INITIATED : Client POST
    INITIATED --> PENDING : Gateway Handshake
    PENDING --> AUTHORIZED : Auth Success (2-Step)
    PENDING --> CAPTURED : Sale Success (1-Step)
    PENDING --> FAILED : Gateway Decline / Timeout
    
    AUTHORIZED --> CAPTURED : Capture Request
    AUTHORIZED --> VOIDED : Void Request
    
    CAPTURED --> PARTIALLY_REFUNDED : Refund < Amount
    CAPTURED --> REFUNDED : Full Refund
    PARTIALLY_REFUNDED --> REFUNDED : Subsequent Refund to Zero
    
    FAILED --> [*]
    VOIDED --> [*]
    REFUNDED --> [*]
```

### State Transition Validation Guard
Every transaction update MUST pass through a state machine validator:
```typescript
const VALID_TRANSITIONS: Record<TransactionStatus, TransactionStatus[]> = {
  [TransactionStatus.INITIATED]: [TransactionStatus.PENDING, TransactionStatus.FAILED],
  [TransactionStatus.PENDING]: [TransactionStatus.AUTHORIZED, TransactionStatus.CAPTURED, TransactionStatus.FAILED],
  [TransactionStatus.AUTHORIZED]: [TransactionStatus.CAPTURED, TransactionStatus.VOIDED, TransactionStatus.FAILED],
  [TransactionStatus.CAPTURED]: [TransactionStatus.PARTIALLY_REFUNDED, TransactionStatus.REFUNDED],
  [TransactionStatus.PARTIALLY_REFUNDED]: [TransactionStatus.PARTIALLY_REFUNDED, TransactionStatus.REFUNDED],
  [TransactionStatus.FAILED]: [],
  [TransactionStatus.VOIDED]: [],
  [TransactionStatus.REFUNDED]: [],
};

export function assertValidTransition(current: TransactionStatus, next: TransactionStatus): void {
  const allowed = VALID_TRANSITIONS[current] ?? [];
  if (!allowed.includes(next)) {
    throw new ConflictException(`Illegal state transition from ${current} to ${next}`);
  }
}
```

---

## 2. Distributed Idempotency Mechanism

### Request Fingerprint
The idempotency fingerprint combines:
1. `Tenant ID`
2. `Merchant Account ID`
3. `Idempotency-Key` header
4. `SHA-256 hash of Request Body`

```typescript
function computeIdempotencyKey(tenantId: string, merchantId: string, headerKey: string, body: unknown): string {
  const bodyHash = crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex');
  return `idempotency:${tenantId}:${merchantId}:${headerKey}:${bodyHash}`;
}
```

### Execution Flow in `IdempotencyInterceptor`:
1. **Header Check:** Ensure `Idempotency-Key` exists on `POST` endpoints. If missing, throw `400 Bad Request`.
2. **Redis Redlock Mutex:**
   - Attempt to acquire lock on `lock:idempotency:${tenantId}:${headerKey}` with 10s TTL.
   - If lock is held by another concurrent request, return `409 Conflict` (Concurrent request in progress).
3. **Lookup Past Result:**
   - Check Redis key `result:idempotency:${tenantId}:${headerKey}`.
   - If found:
     - Verify stored body hash matches incoming body hash. If mismatch, return `422 Unprocessable Entity` (Idempotency key reused with different payload).
     - If matches, return stored response immediately with header `X-Idempotency-Replay: true`.
4. **Execute Handler:**
   - Process transaction through gateway.
   - Persist response payload in Redis with 24-hour TTL.
5. **Release Lock:**
   - Release distributed lock in `finally` block.

---

## 3. Concurrency & Race Condition Verification

Agents should verify idempotency with automated concurrent stress tests:
```bash
# Example curl script to test parallel requests with same key
curl -X POST http://localhost:3000/api/v1/payments/terminals/sale \
  -H "Idempotency-Key: test-key-1" -d '{"amount":10}' &
curl -X POST http://localhost:3000/api/v1/payments/terminals/sale \
  -H "Idempotency-Key: test-key-1" -d '{"amount":10}' &
wait
```
Expected: Exactly one request processes and returns `200/201`, while the second returns `409 Conflict` (if concurrent) or identical cached `200` with `X-Idempotency-Replay: true` (if sequential).
