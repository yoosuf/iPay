# Agentic Worktree: Phase 4 — Tokenization & Refunds

- **Target Branch:** `feat/phase-4-tokens-and-refunds`
- **Worktree Directory:** `.worktrees/p4-tokens-refunds`
- **Related Skill:** `payment-idempotency-and-state`, `payment-gateway-adapter`, `payment-e2e-testing`
- **Prerequisites:** Phase 3 complete (`feat/phase-3-web-and-webhooks` merged into base)

---

## 1. Objectives & Deliverables
Implement customer payment method tokenization (saved cards for recurring billing), charging stored tokens, full and partial refunds with strict over-refund prevention, and payment voids.

---

## 2. Step-by-Step Task Tree

```mermaid
graph TD
    T1["Task 4.1: Tokenization Domain Aggregate & Payrix/Stripe Adapters"] --> T2["Task 4.2: TokensController (register, sale, revoke)"]
    T2 --> T3["Task 4.3: Refund Entity & State Transitions"]
    T3 --> T4["Task 4.4: Over-Refund Prevention Concurrency Guard"]
    T4 --> T5["Task 4.5: RefundsController (POST /refunds, GET /refunds/:ref)"]
    T5 --> T6["Task 4.6: Comprehensive Token & Refund Integration Tests"]
```

### Detailed Tasks:
1. **Task 4.1: Tokenization Domain Model**
   - Implement `StoredPaymentMethod` entity (masked card only, `gateway_token`, `customer_reference`).
   - Implement `tokenize()` method on `PayrixGatewayAdapter` and `StripeGatewayAdapter`.

2. **Task 4.2: Tokens Endpoints**
   - Implement `POST /api/v1/payments/tokens/register`.
   - Implement `POST /api/v1/payments/tokens/sale`.
   - Implement `DELETE /api/v1/payments/tokens/:tokenId`.

3. **Task 4.3: Refund State Machine & Entities**
   - Implement `RefundTransaction` entity.
   - Enforce state transitions: `CAPTURED -> PARTIALLY_REFUNDED -> REFUNDED`.

4. **Task 4.4: Over-Refund Prevention Guard**
   - Calculate remaining refundable balance: `capturedAmount - sum(existing_successful_refunds)`.
   - Enforce database row-level lock (`SELECT ... FOR UPDATE`) or Redis mutex during refund execution to prevent concurrent over-refund race conditions.
   - Reject refund attempts exceeding the capturable balance with `422 Unprocessable Entity`.

5. **Task 4.5: Refunds Endpoints**
   - Implement `POST /api/v1/payments/refunds`.
   - Implement `GET /api/v1/payments/refunds/:refundReference`.
   - Implement void authorization endpoint for uncaptured authorizations.

---

## 3. Definition of Done (DoD) & Verification
- [ ] Customers can register tokens, pay with tokens, and revoke tokens without storing raw PAN.
- [ ] Full refunds transition transaction status to `REFUNDED`.
- [ ] Partial refunds transition transaction status to `PARTIALLY_REFUNDED`.
- [ ] Any refund exceeding original amount fails with `422 Unprocessable Entity`.
- [ ] Concurrent refund requests cannot bypass the balance check.
