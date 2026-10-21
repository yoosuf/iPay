# Agentic Worktree: Phase 2 — Core Processing & Terminal Payments

- **Target Branch:** `feat/phase-2-core-processing`
- **Worktree Directory:** `.worktrees/p2-core-processing`
- **Related Skill:** `payment-idempotency-and-state`, `payment-gateway-adapter`, `payment-multitenancy-security`
- **Prerequisites:** Phase 1 complete (`feat/phase-1-foundation` merged into base)

---

## 1. Objectives & Deliverables
Implement authentication, multi-tenant request scoping, the card-present terminal payment endpoint (`POST /api/v1/payments/terminals/sale`), the `TillGatewayAdapter` integration, and the distributed Redis Redlock `IdempotencyInterceptor`.

---

## 2. Step-by-Step Task Tree

```mermaid
graph TD
    T1["Task 2.1: ApiKeyGuard & AsyncLocalStorage Tenant Scoping"] --> T2["Task 2.2: Transaction Aggregate & Finite State Machine"]
    T2 --> T3["Task 2.3: TillGatewayAdapter (Card-Present Push)"]
    T3 --> T4["Task 2.4: Distributed Idempotency Interceptor (Redis Redlock)"]
    T4 --> T5["Task 2.5: TerminalsController (sale, pair, cancel)"]
    T5 --> T6["Task 2.6: Integration & Race Condition Tests"]
```

### Detailed Tasks:
1. **Task 2.1: Multi-Tenancy Scoping**
   - Create `ApiKeyGuard` validating `X-API-Key` hashed in database.
   - Implement `TenantInterceptor` populating `AsyncLocalStorage` tenant context.

2. **Task 2.2: Payment Aggregate & State Machine**
   - Implement `PaymentTransaction` domain aggregate in `src/modules/payments/domain/`.
   - Enforce state transitions: `INITIATED -> PENDING -> CAPTURED / FAILED`.
   - Record immutable transition entries in `TRANSACTION_AUDIT_LOG`.

3. **Task 2.3: Till Gateway Adapter**
   - Implement `TillGatewayAdapter` with REST client for Till Payments Cloud POS.
   - Handle terminal push transactions and normalize response codes into `NormalizedErrorCode`.

4. **Task 2.4: Redis Redlock Idempotency**
   - Implement `IdempotencyInterceptor`:
     - Mandatory `Idempotency-Key` header check.
     - Acquire distributed Redlock mutex with 10s TTL.
     - Store and replay cached responses with `X-Idempotency-Replay: true`.
     - Reject concurrent duplicate requests with `409 Conflict`.

5. **Task 2.5: Terminal API Controllers**
   - Implement `POST /api/v1/payments/terminals/pair`.
   - Implement `POST /api/v1/payments/terminals/sale`.
   - Implement `POST /api/v1/payments/terminals/cancel`.

---

## 3. Definition of Done (DoD) & Verification
- [ ] End-to-end terminal sale test passes using both `MockGatewayAdapter` and mocked `TillGatewayAdapter`.
- [ ] Concurrent requests with the same `Idempotency-Key` correctly return `409 Conflict` on the duplicate in-flight call.
- [ ] Requesting with an existing key returns the exact cached result without re-executing against the PSP.
- [ ] All database queries strictly filter by `tenant_id`.
