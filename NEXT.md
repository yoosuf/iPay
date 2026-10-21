# HS Payment Services (`hs_payment_engine`) — Next Steps, Missing Integrations & Production Gaps

This document identifies completed architectural milestones, operational gaps, external sandbox certifications, and planned enhancements for the continuous evolution of **HS Payment Services**.

---

## 1. Executive Summary & Current State

The payment microservice has achieved complete implementation of the 5-phase foundation, core processing, web payment, tokenization/refunds, and hardening roadmap:

- **Architecture:** Enterprise Modular Monolith adhering to Hexagonal Architecture (Ports & Adapters) and Domain-Driven Design (DDD).
- **Core DDD Aggregates:**
  - `PaymentTransactionAggregate`: State machine transitions (`INITIATED`, `PENDING`, `CAPTURED`, `DECLINED`, `REFUNDED`, `VOIDED`, `FAILED`), cascade attempts, domain event publishing.
  - `StoredPaymentMethodAggregate`: Card tokenization, brand classification, default payment method assignment, customer references.
  - `JournalEntryAggregate`: Double-entry accounting balancing invariant ($\sum \text{Debits} = \sum \text{Credits}$).
  - `SubscriptionAggregate`: Billing intervals, automated renewals, exponential dunning retries, and cancellation lifecycles.
  - `DisputeAggregate`: Chargeback handling, pre-chargeback deflection (Ethoca/Verifi), and automated EMV 3DS liability shift compilation.
  - `WebhookDeliveryAggregate`: Outbound delivery tracking, exponential backoff ($60 \times 2^{n-1}\text{s}$), and dead-letter queuing (`DEAD_LETTER`).
  - `MerchantAccountAggregate`: Tenant scoping, business classification (`ECOM`, `SAAS`, `CREATOR`, `RETAIL_POS`, `MARKETPLACE`, `GLOBAL`).
- **Security & Compliance:**
  - PCI-DSS SAQ-A compliance (PAN never logged, stored, or transmitted; only masked `CardSummaryVO`).
  - Database-level AES-256-GCM encryption for all PSP credentials with 60s in-memory TTL caching.
  - Pino logger configured with automatic sensitive data redaction (`cardNumber`, `pan`, `cvv`, `apiKey`, `password`, `secret`).
  - RFC 7807 problem details exception filter with normalized error taxonomy.
- **Test Metrics:**
  - **37 test suites passed, 158 unit & integration tests passing (100% pass rate)**.
  - TypeScript strict compilation with zero errors.

---

## 2. Identified Gaps & Missing External Integrations

While the software architecture, state machines, domain models, and mock/sandbox adapters are production-ready, deploying into live financial processing requires addressing the following external dependencies and operational gaps:

### A. Real-World PSP Sandboxes & Live Credentials
| Provider / Rail | Current Implementation | Missing Production Integration / Gap | Action Required |
| :--- | :--- | :--- | :--- |
| **Till Payments / POS Terminals** | `TillGatewayAdapter` with Cloud POS pairing and prompt simulation. | Physical Verifone/Pax terminals and live Till Core API test credentials (`till_api_key`, `till_merchant_id`). | Register physical hardware serial numbers via `POST /api/v1/payments/terminals/pair` and execute live card dips/taps. |
| **Apple Pay** | Merchant session validation and token decryptor abstraction. | Apple Pay Merchant Identity Certificate (`.p12` / `.pem`) and Merchant Private Key issued by Apple Developer Portal. | Generate CSR, sign with Apple Developer account, upload PEM credentials to `gateway_configs` table. |
| **Google Pay** | Gateway tokenization specification and token forwarder. | Live Google Pay Merchant ID and Business Profile approval in Google Pay & Wallet Console. | Complete Google Pay business verification and replace demo `12345678901234567890` ID with approved merchant ID. |
| **Stripe** | Complete adapter with PaymentIntent, 3DS2, and Webhook verification. | Live Stripe account restricted API keys (`rk_live_*`) and live webhook endpoint signing secret. | Configure live Stripe webhook endpoint pointing to `https://api.yourdomain.com/api/v1/webhooks/STRIPE`. |
| **Checkout.com / Nuvei / CCBill** | Full adapter contracts with cascading, soft-decline normalization, and refund APIs. | Live merchant accounts with processing MID, public/secret keys, and settlement currency contracts. | Insert encrypted merchant credentials via `POST /api/v1/gateways/configs`. |
| **Pix (Brazil)** | Mock Pix instant payment adapter with QR code payload generation. | Live Central Bank of Brazil (BACEN) authorized Pix payment service provider (e.g. EBANX, dLocal). | Integrate production Pix webhook for instant `PixPaymentCompletedEvent` reception. |
| **Crypto Rails (USDT/USDC)** | Direct deposit address generation and confirmation polling mock. | Integration with an enterprise crypto custody engine or gateway (e.g. Fireblocks, BitPay, Coinbase Commerce). | Connect to live blockchain node or Fireblocks webhook for on-chain block confirmations. |

---

### B. Distributed Infrastructure & Scaling Gaps

1. **BullMQ Background Cluster Worker:**
   - **Current:** `OutboundWebhookDispatcherService` handles outbound retries in-memory with Redis fallback.
   - **Gap:** In high-volume production (millions of webhooks/day), outbound webhooks must be enqueued into BullMQ / Redis Streams with dedicated worker processes, Bull Board UI monitoring, and partition-based concurrency limits per merchant.
   - **Recommendation:** Add `@nestjs/bullmq` worker module with Redis queue persistence across pod restarts.

2. **Ephemeral Testcontainers for CI/CD:**
   - **Current:** GitHub Actions runs 158 in-memory tests and compilation checks.
   - **Gap:** Continuous integration does not spin up real PostgreSQL 16 and Redis 7 Docker containers during pull requests.
   - **Recommendation:** Add `testcontainers` integration test runner in `test/integration/` executed via `.github/workflows/ci.yml`.

3. **Real-Time POS Cashier Updates (WebSockets / SSE):**
   - **Current:** Retail POS terminal sale (`POST /api/v1/payments/terminals/sale`) awaits terminal push.
   - **Gap:** When a customer taps their card on a physical terminal, the cashier's tablet/POS UI needs instant feedback without long-polling.
   - **Recommendation:** Implement a WebSocket gateway (`@nestjs/websockets` / Socket.IO) to push terminal state events (`TERMINAL_AWAITING_CARD`, `TERMINAL_PIN_ENTERED`, `TERMINAL_APPROVED`) directly to the POS frontend.

4. **Multi-Currency Dynamic FX Rate Engine:**
   - **Current:** `Money` Value Object enforces minor-unit calculations and currency match invariants. Multi-currency cross-settlement assumes 1:1 or requires external conversion.
   - **Gap:** Real-time conversion rates (e.g. customer pays in JPY, merchant settles in USD) are not yet fetched from an automated rate provider.
   - **Recommendation:** Add an `FxRateProviderService` connecting to OpenExchangeRates or European Central Bank (ECB) with 15-minute Redis caching.

5. **Dynamic 3DS2 Challenge Friction Flow:**
   - **Current:** `DisputeAggregate` compiles 3DS liability shift proofs; adapters return 3DS redirect URLs when `requiresAction` is true.
   - **Gap:** Consuming mobile apps and hosted checkouts require standard 3DS2 device fingerprint collection and frictionless iframe embedding compliant with EMVCo 2.2+.
   - **Recommendation:** Implement a 3DS2 SDK component or drop-in JS snippet for customer challenge iframes.

---

## 3. Prioritized Implementation Roadmap for Next Sprint

```mermaid
graph TD
    A["Sprint 1: BullMQ Worker & Testcontainers"] --> B["Sprint 2: Apple Pay / Google Pay Certs & Live PSP Testing"]
    B --> C["Sprint 3: WebSockets for Retail POS & 3DS2 Challenge Iframe"]
    C --> D["Sprint 4: Multi-Currency FX Engine & Compliance Audit Pack"]
```

### Sprint 1: Reliability & Infrastructure Hardening
- [ ] Add `@nestjs/bullmq` and Bull Board dashboard at `/admin/queues` for outbound webhook dead-letter inspection.
- [ ] Implement Testcontainers E2E test suite running real Postgres & Redis instances in GitHub Actions.
- [ ] Stress-test Redis Redlock under 1,000 requests/sec distributed cluster load.

### Sprint 2: External Gateway Certifications
- [ ] Obtain Apple Developer Merchant Certificate and upload via `GatewayConfigService`.
- [ ] Connect Stripe and Checkout.com live sandbox accounts and run end-to-end card authorizations.
- [ ] Pair live Till Verifone V400m test terminal and execute live chip/PIN authorization.

### Sprint 3: Retail POS & User Experience
- [ ] Setup WebSocket gateway for POS cashier terminals.
- [ ] Implement 3DS2 friction challenge modal for hosted checkout sessions.
- [ ] Build automated dunning email dispatcher triggered on `SubscriptionPastDueDomainEvent`.

### Sprint 4: Financial & Compliance Rollout
- [ ] Integrate real-time FX feed for automated multi-currency cross-border settlement.
- [ ] Perform penetration testing and generate PCI-DSS SAQ-A AOC (Attestation of Compliance) evidence package.
- [ ] Complete SOC 2 Type II audit logging trail configuration with cloud-stored audit archives.
