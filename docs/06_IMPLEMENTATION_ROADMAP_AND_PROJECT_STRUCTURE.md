# 06 — Implementation Roadmap & Project Structure

## 1. Canonical Universal NestJS Project Layout

The codebase follows NestJS modular architecture with domain-driven boundaries, structured to power any consuming application:

```text
hs_payment_services/
├── docker/
│   ├── Dockerfile                 # Multi-stage production container
│   └── docker-compose.yml         # Local Postgres 16 + Redis 7 + App stack
├── docs/                          # Comprehensive 10-Specification Suite
├── k8s/                           # Production Kubernetes manifests (Deployment, HPA, ConfigMap)
├── scripts/
│   └── setup-agentic-worktrees.sh # Git worktree setup for parallel agent development
├── src/
│   ├── app.module.ts              # Root modular monolith composition
│   ├── main.ts                    # Bootstrap entrypoint (Swagger, RFC 7807, Shutdown hooks)
│   │
│   ├── common/                    # Cross-cutting enterprise infrastructure
│   │   ├── events/                # Domain event contracts (PaymentCaptured, DisputeOpened, etc.)
│   │   ├── filters/               # RFC 7807 GlobalHttpExceptionFilter
│   │   ├── interceptors/          # Distributed Redlock IdempotencyInterceptor
│   │   └── redis/                 # IORedis client & Redlock distributed mutex
│   │
│   ├── database/                  # Enterprise multi-tenant persistence
│   │   ├── entities/              # Tenant, MerchantAccount, Transaction, CascadeAttempt
│   │   ├── database.module.ts     # TypeOrmModule dynamic root configuration
│   │   └── seed.service.ts        # Bootstrap tenant & merchant account seeding
│   │
│   ├── health/                    # Dual health probes (/health/live, /health/ready)
│   │
│   └── modules/                   # Enterprise Modular Monolith Bounded Contexts
│       ├── tenancy/               # AsyncLocalStorage request tenant isolation
│       ├── gateways/              # Pluggable PSP Adapters & dynamic registry
│       ├── routing/               # Smart Routing, BIN intelligence & auto-cascade
│       ├── payments/              # Universal charges & payment orchestration
│       ├── ledger/                # Double-entry accounting & 80/20 OnlyFans commission engine
│       ├── subscriptions/         # Recurring billing, plans & smart dunning
│       ├── disputes/              # Ethoca/Verifi pre-chargeback alerts & 3DS2 shift
│       └── webhooks/              # Raw HMAC verification & outbound event dispatchers
└── test/
    ├── unit/                      # Fast unit tests (>90% domain coverage)
    ├── integration/               # Redis Redlock, circuit breaker, encryption tests
    └── e2e/                       # Full flow e2e tests using Testcontainers
```

---

## 2. Phased Implementation Roadmap

```mermaid
gantt
    title Universal Payment Engine Implementation Roadmap
    dateFormat  YYYY-MM-DD
    section Phase 1: Foundation
    Scaffold NestJS & Docker Environment       :p1_1, 2026-11-01, 3d
    DB Schema, Migrations & Redis Setup         :p1_2, after p1_1, 4d
    Hexagonal Gateway Interface & Mock Adapter :p1_3, after p1_2, 3d
    section Phase 2: Core Processing & Routing
    Auth & Multi-Tenant Scoping Guards         :p2_1, after p1_3, 4d
    Smart Routing & Multi-Acquirer Cascading   :p2_2, after p2_1, 4d
    Idempotency Interceptor (Redis Redlock)    :p2_3, after p2_2, 3d
    Universal Charge & Terminal Sale Endpoints :p2_4, after p2_3, 4d
    section Phase 3: Web, APMs & Webhooks
    Hosted Checkout Sessions & Ephemeral Tokens :p3_1, after p2_4, 4d
    Inbound Webhook Verification & Deduplication:p3_2, after p3_1, 4d
    BullMQ Outbound Callback Dispatcher        :p3_3, after p3_2, 3d
    section Phase 4: Tokens, Refunds & Crypto
    Tokenization & 1-Click Saved Payments      :p4_1, after p3_3, 4d
    Full/Partial Refunds & Over-Refund Guard   :p4_2, after p4_1, 3d
    APM & Crypto Stablecoin Fallback Rails      :p4_3, after p4_2, 3d
    section Phase 5: Hardening & Observability
    OpenAPI Documentation & Swagger UI         :p5_1, after p4_3, 3d
    Circuit Breakers, Health Probes & Metrics  :p5_2, after p5_1, 3d
    End-to-End Stress & Chaos Tests             :p5_3, after p5_2, 4d
```

### Phase Status & Execution Progress

| Phase | Description | Status | Key Deliverables Completed |
| :--- | :--- | :--- | :--- |
| **Phase 1: Foundation** | Scaffold, Docker, DB, Ports & Mock Adapter | ✅ **Completed** | NestJS scaffold, Postgres 16 migrations, Redis Redlock, Mock adapter |
| **Phase 2: Core Processing & Routing** | Smart Routing, Cascading, Charges, Terminals | ✅ **Completed** | Strategy-pattern smart routing, Till Cloud POS adapter (`/terminals`), DDD `PaymentTransactionAggregate`, `Money` VO, `TypeOrmPaymentTransactionRepository` |
| **Phase 3: Web, APMs & Wallets** | Hosted Checkout, Digital Wallets, Webhooks | ✅ **Completed** | Apple Pay & Google Pay engine (`/apple-pay`, `/google-pay`), Hosted Checkout Sessions (`POST/GET/expire /checkout/sessions`), DB-level AES-256-GCM credentials (`gateway_configs`), Inbound HMAC webhook verification (`/webhooks/:gatewayCode`), Outbound Webhook Dispatcher with HMAC `X-OpusPay-Signature` & Dead-Letter Queue |
| **Phase 4: Tokens, Refunds & Voids** | Tokenization, Over-refund guard, Voids | ✅ **Completed** | Customer tokenization (`StoredPaymentMethodEntity`, `POST/DELETE /tokens/*`), full & partial refunds (`RefundTransactionEntity`, `POST /refunds`), mathematical over-refund concurrency guard with Redis mutex, and void authorization (`POST /void`) |
| **Phase 5: Hardening & Observability** | OpenAPI, Prometheus, Probes, Ledger, Subs, Disputes | ✅ **Completed** | Swagger UI (`/docs`), Prometheus exposition (`/metrics`), Terminus probes (`/health/live`, `/health/ready`), Double-Entry Ledger Aggregate & Payouts, Subscriptions Aggregate & Exponential Backoff Dunning, Disputes Aggregate & Ethoca pre-alert deflection, Pino sensitive log redaction (PCI-DSS), GitHub Actions CI/CD pipeline, and 158 passing tests across 37 test suites |

#### Phase 1: Project Foundation & Clean Architecture
- Scaffold NestJS with TypeScript strict mode.
- Establish Docker Compose for local PostgreSQL + Redis.
- Define `IPaymentGatewayAdapter` and build `MockGatewayAdapter` for offline testing.

#### Phase 2: Multi-Tenancy, Smart Routing & Core Processing
- Implement `ApiKeyGuard` and request-scoped `AsyncLocalStorage` tenant context.
- Implement Smart Routing Engine with Strategy Pattern (`IRoutingRuleStrategy`), BIN analysis, circuit breakers, and real-time cascading.
- Build Redis-backed distributed lock `IdempotencyInterceptor`.
- Implement `POST /api/v1/payments/charges` and `POST /api/v1/payments/terminals/sale` with `TillGatewayAdapter`.
- Enforce Domain-Driven Design (DDD): `PaymentTransactionAggregate`, `Money` Value Object, `PaymentTransactionRepositoryPort` port, and `TypeormPaymentTransactionRepository`.

#### Phase 3: Web, APMs & Wallets
- Implement Digital Wallets Engine (`/apple-pay/validate-merchant`, `/apple-pay/config`, `/google-pay/config`, `/wallets/charge`).
- Implement Hosted Checkout Sessions (`POST /checkout/sessions`, `GET /:sessionId`, `POST /:sessionId/expire`).
- Implement DB-level AES-256-GCM encryption for gateway credentials (`gateway_configs` with 60s TTL cache).
- Implement raw body HMAC webhook pipeline (`/webhooks/:gatewayCode`) with replay protection and deduplication.

#### Phase 4: Tokens, Refunds & Voids
- Customer payment method tokenization (`StoredPaymentMethodEntity`, `POST /tokens/register`, `POST /tokens/sale`).
- Full & partial refunds (`RefundTransactionEntity`, `POST /refunds`) with mathematical over-refund concurrency guard.
- Transaction void authorization (`POST /void`).

#### Phase 5: Hardening, Observability & Advanced Domains
- **Prometheus Telemetry (`MetricsModule`):** Exposes `GET /metrics` in Prometheus format with transaction counters, volume by currency/gateway, cascade attempt statistics, and decline code breakdowns.
- **Health Probes (`HealthController`):** Dual Kubernetes probes (`GET /health/live`, `GET /health/ready`) checking DB connectivity, Redis latency, and memory allocations.
- **Double-Entry General Ledger DDD (`LedgerModule`):** `JournalEntryAggregate` enforcing mathematical equality between Debits and Credits ($\sum \text{Debits} = \sum \text{Credits}$), `PostingLine` Value Object, and `LedgerRepositoryPort` (DIP).
- **Subscriptions & Recurring Engine DDD (`SubscriptionsModule`):** `SubscriptionAggregate`, `BillingCycle` Value Object, and Strategy Pattern for `ExponentialBackoffDunningStrategy` with automated past-due state transitions.
- **Disputes & Fraud Mitigation DDD (`DisputesModule`):** `DisputeAggregate` supporting instant pre-alert refund deflection (Ethoca/Verifi) and automatic EMV 3DS liability shift evidence compilation.

#### Phase 3: Hosted Web Checkout, Digital Wallets & Webhooks
- Implement Digital Wallets: Apple Pay merchant session validation, PKPaymentToken decoding, and Google Pay API v2 tokens.
- Implement Hosted Checkout Sessions: `POST /api/v1/checkout/sessions`, `GET /:sessionId`, `POST /:sessionId/expire` with 30-min TTL.
- Implement Database-level credential encryption: `gateway_configs` table with AES-256-GCM and 60-second in-memory decryption cache.
- Implement Inbound PSP Webhook Pipeline: raw body HMAC signature verification (`stripe-signature` timestamp drift check, Till HMAC, Checkout HMAC), replay deduplication, and transaction status synchronization.

#### Phase 4: Tokenization, Refunds & Voids
- Implement customer payment method tokenization: `StoredPaymentMethodEntity`, `TokensService`, `TokensController` (`register`, `sale`, `customer/:ref`, `revoke`).
- Implement full and partial refunds: `RefundTransactionEntity`, `RefundsService`, `RefundsController` (`POST /refunds`, `GET /refunds/:ref`).
- Enforce strict mathematical over-refund prevention concurrency guard with Redis distributed lock.
- Implement void authorization: `POST /api/v1/payments/void` for uncaptured authorizations.

#### Phase 5: Hardening & Production Readiness
- Complete `@nestjs/swagger` annotations for 100% interactive OpenAPI coverage.
- Stress test idempotency and concurrent requests under high load.
- Configure health checks (`/health/live`, `/health/ready`), circuit breakers, and Prometheus metrics.
