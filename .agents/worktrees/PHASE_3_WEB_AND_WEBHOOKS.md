# Agentic Worktree: Phase 3 — Web Pay & Webhook Pipeline

- **Target Branch:** `feat/phase-3-web-and-webhooks`
- **Worktree Directory:** `.worktrees/p3-web-webhooks`
- **Related Skill:** `payment-webhook-pipeline`, `payment-gateway-adapter`
- **Prerequisites:** Phase 2 complete (`feat/phase-2-core-processing` merged into base)

---

## 1. Objectives & Deliverables
Implement hosted web checkout sessions (for e-commerce/QR pay), raw HTTP body preservation, cryptographic HMAC webhook verification for inbound PSP events, and the BullMQ asynchronous outbound callback worker.

---

## 2. Step-by-Step Task Tree

```mermaid
graph TD
    T1["Task 3.1: Hosted Checkout Sessions (POST /checkout/sessions)"] --> T2["Task 3.2: RawBody Preservation Middleware"]
    T2 --> T3["Task 3.3: Webhook Ingestion Controller & HMAC Guard"]
    T3 --> T4["Task 3.4: Inbound Webhook Deduplication & State Update"]
    T4 --> T5["Task 3.5: BullMQ Outbound Callback Dispatcher"]
    T5 --> T6["Task 3.6: E2E Webhook & Callback Tests"]
```

### Detailed Tasks:
1. **Task 3.1: Checkout Sessions**
   - Implement `POST /api/v1/payments/checkout/sessions`.
   - Implement `GET /api/v1/payments/checkout/sessions/:sessionId`.
   - Implement `POST /api/v1/payments/checkout/sessions/:sessionId/expire`.
   - Connect session creation with `StripeGatewayAdapter.initHostedCheckout()`.

2. **Task 3.2: RawBody Preservation**
   - Configure NestJS raw body preservation to retain unmodified Buffer on `req.rawBody`.

3. **Task 3.3: Webhook Verification**
   - Implement `POST /api/v1/webhooks/:gatewayCode`.
   - Implement `WebhookSignatureGuard`:
     - Stripe: Validate `stripe-signature` header against timestamp and HMAC secret.
     - Till: Validate HMAC-SHA256 signature against merchant webhook secret.
     - Reject signatures older than 5 minutes.

4. **Task 3.4: Webhook Deduplication**
   - Check `(gateway_code, gateway_event_id)` against processed event log.
   - Idempotently update transaction state upon verified events (`payment_intent.succeeded`, etc.).

5. **Task 3.5: BullMQ Outbound Callbacks**
   - Setup `OutboundCallbackProcessor` with BullMQ.
   - Dispatch webhooks to merchant webhook endpoints with HMAC-SHA256 signature header (`X-OpusPay-Signature`).
   - Implement exponential backoff (5 retries) and dead-letter queue.

---

## 3. Definition of Done (DoD) & Verification
- [ ] Inbound webhooks with valid HMAC signatures process and update transaction states.
- [ ] Inbound webhooks with invalid signatures or expired timestamps are rejected with `400/401`.
- [ ] Duplicate webhook deliveries are safely acknowledged with `200 OK` without double-processing.
- [ ] BullMQ successfully dispatches outbound notifications and retries on simulated failure.
