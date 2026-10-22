# 06 — Implementation Roadmap & Project Structure

## 1. Canonical Universal NestJS Project Layout

The codebase follows NestJS modular architecture with domain-driven boundaries, structured to power any consuming application:

```text
hs_payment_services/
├── docker/
│   ├── Dockerfile                 # Multi-stage production container
│   └── docker-compose.yml         # Local Postgres 16 + Redis 7 + App stack
├── docs/                          # Comprehensive 12-Document Specification Suite
├── k8s/                           # Production Kubernetes manifests (Deployment, HPA, ConfigMap, PDB, Ingress)
├── scripts/
│   ├── setup-agentic-worktrees.sh # Git worktree setup for parallel agent development
│   └── production-rollout-check.sh# Automated pre-flight production verification
├── src/
│   ├── app.module.ts              # Root modular monolith composition
│   ├── main.ts                    # Bootstrap entrypoint (Swagger, RFC 7807, Shutdown hooks, Keep-Alive)
│   │
│   ├── common/                    # Cross-cutting enterprise infrastructure
│   │   ├── crypto/                # AES-256-GCM authenticated encryption service
│   │   ├── events/                # Domain event contracts (PaymentCaptured, DisputeOpened, etc.)
│   │   ├── filters/               # RFC 7807 GlobalHttpExceptionFilter
│   │   ├── interceptors/          # Distributed Redlock IdempotencyInterceptor
│   │   └── redis/                 # IORedis client & Redlock distributed mutex
│   │
│   ├── database/                  # Enterprise multi-tenant persistence
│   │   ├── entities/              # Tenant, MerchantAccount, Transaction, CascadeAttempt, Refund, StoredPaymentMethod, GatewayConfig
│   │   ├── database.module.ts     # TypeOrmModule dynamic root configuration
│   │   └── seed.service.ts        # Bootstrap tenant & merchant account seeding
│   │
│   ├── health/                    # Dual health probes (/health/live, /health/ready)
│   │
│   └── modules/                   # Enterprise Modular Monolith Bounded Contexts
│       ├── tenancy/               # AsyncLocalStorage request tenant isolation & merchant aggregates
│       ├── gateways/              # Pluggable PSP Adapters, dynamic factory & AES-256-GCM configs
│       ├── routing/               # Smart Routing, BIN intelligence & auto-cascade orchestrator
│       ├── payments/              # Universal charges, digital wallets, checkout sessions, tokens, terminals & refunds
│       ├── ledger/                # Double-entry accounting & 80/20 platform commission engine
│       ├── subscriptions/         # Recurring billing, plans, dunning retries & lifecycle FSM
│       ├── disputes/              # Ethoca/Verifi pre-chargeback alerts deflection & 3DS2 shift
│       ├── webhooks/              # Raw HMAC verification & outbound event dispatchers
│       └── metrics/               # Prometheus metrics exposition (/metrics)
└── test/
    ├── unit/                      # Fast domain and aggregate unit tests
    └── integration/               # Redis Redlock, circuit breaker, encryption, routing & cascading tests
```

---

## 2. Phased Implementation Roadmap

```mermaid
gantt
    title Universal Payment Engine Implementation Roadmap
    dateFormat  YYYY-MM-DD
    section Phase 1: Foundation
    Scaffold NestJS & Docker Environment       :done, p1_1, 2026-11-01, 3d
    DB Schema, Migrations & Redis Setup         :done, p1_2, after p1_1, 4d
    Hexagonal Gateway Interface & Mock Adapter :done, p1_3, after p1_2, 3d
    section Phase 2: Core Processing & Routing
    Auth & Multi-Tenant Scoping Guards         :done, p2_1, after p1_3, 4d
    Smart Routing & Multi-Acquirer Cascading   :done, p2_2, after p2_1, 4d
    Idempotency Interceptor (Redis Redlock)    :done, p2_3, after p2_2, 3d
    Universal Charge & Terminal Sale Endpoints :done, p2_4, after p2_3, 4d
    section Phase 3: Web, APMs & Webhooks
    Hosted Checkout Sessions & Ephemeral Tokens :done, p3_1, after p2_4, 4d
    Inbound Webhook Verification & Deduplication:done, p3_2, after p3_1, 4d
    Outbound Event Webhook Dispatcher          :done, p3_3, after p3_2, 3d
    section Phase 4: Tokens, Refunds & Wallets
    Tokenization & 1-Click Saved Payments      :done, p4_1, after p3_3, 4d
    Full/Partial Refunds & Over-Refund Guard   :done, p4_2, after p4_1, 3d
    Digital Wallets (Apple/Google Pay) & APMs  :done, p4_3, after p4_2, 3d
    section Phase 5: Hardening & Observability
    OpenAPI Documentation & Swagger UI         :done, p5_1, after p4_3, 3d
    Circuit Breakers, Health Probes & Metrics  :done, p5_2, after p5_1, 3d
    Double-Entry Ledger, Subs, Disputes DDD    :done, p5_3, after p5_2, 4d
```

### Phase Status & Execution Progress

| Phase | Description | Status | Key Deliverables Completed |
| :--- | :--- | :--- | :--- |
| **Phase 1: Foundation** | Scaffold, Docker, DB, Ports & Mock Adapter | ✅ **Completed** | NestJS scaffold, Postgres 16 migrations, Redis Redlock, Mock adapter, TypeORM database module |
| **Phase 2: Core Processing & Routing** | Smart Routing, Cascading, Charges, Terminals | ✅ **Completed** | Strategy-pattern smart routing (`IRoutingRuleStrategy`), Till Cloud POS adapter (`/api/v1/payments/terminals`), DDD `PaymentTransactionAggregate`, `Money` VO, `TypeOrmPaymentTransactionRepository` |
| **Phase 3: Web, APMs & Wallets** | Hosted Checkout, Digital Wallets, Webhooks | ✅ **Completed** | Apple Pay & Google Pay engine (`/api/v1/payments/wallets/*`), Hosted Checkout Sessions (`/api/v1/checkout/sessions`), DB-level AES-256-GCM credentials (`gateway_configs` with 60s TTL cache), Inbound HMAC webhook verification (`/api/v1/webhooks/:gatewayCode`), Outbound Webhook Dispatcher with HMAC `X-OpusPay-Signature` & Dead-Letter Queue |
| **Phase 4: Tokens, Refunds & Voids** | Tokenization, Over-refund guard, Voids | ✅ **Completed** | Customer tokenization (`StoredPaymentMethodEntity`, `POST /api/v1/payments/tokens/*`), full & partial refunds (`RefundTransactionEntity`, `POST /api/v1/payments/refunds`), mathematical over-refund concurrency guard with Redis mutex, and void authorization (`POST /api/v1/payments/void`) |
| **Phase 5: Hardening & Observability** | OpenAPI, Prometheus, Probes, Ledger, Subs, Disputes | ✅ **Completed** | Swagger UI (`/docs`), Prometheus exposition (`/metrics`), Terminus probes (`/health/live`, `/health/ready`), Double-Entry Ledger Aggregate & Payouts (`/api/v1/ledger/*`), Subscriptions Aggregate & Exponential Backoff Dunning (`/api/v1/subscriptions/*`), Disputes Aggregate & Ethoca pre-alert deflection (`/api/v1/disputes/*`), Pino sensitive log redaction (PCI-DSS), GitHub Actions CI/CD pipeline, and 158 passing tests across 37 test suites |

---

## 3. Detailed Phase Breakdown

#### Phase 1: Project Foundation & Clean Architecture
- Scaffold NestJS with TypeScript strict mode.
- Establish Docker Compose for local PostgreSQL 16 + Redis 7.
- Define `IPaymentGatewayAdapter` hexagonal port and build `MockGatewayAdapter` for offline testing.

#### Phase 2: Multi-Tenancy, Smart Routing & Core Processing
- Implement `ApiKeyGuard` and request-scoped `AsyncLocalStorage` tenant context (`TenancyModule`).
- Implement Smart Routing Engine with Strategy Pattern (`IRoutingRuleStrategy`), BIN analysis, circuit breakers, and real-time cascading across acquirers.
- Build Redis-backed distributed lock `IdempotencyInterceptor` preventing concurrent duplicate charges.
- Implement `POST /api/v1/payments/charges` and `POST /api/v1/payments/terminals/sale` with `TillGatewayAdapter`.
- Enforce Domain-Driven Design (DDD): `PaymentTransactionAggregate`, `Money` Value Object, `PaymentTransactionRepositoryPort` port, and `TypeOrmPaymentTransactionRepository`.

#### Phase 3: Hosted Web Checkout, Digital Wallets & Webhooks
- Implement Digital Wallets: Apple Pay merchant session validation (`/api/v1/payments/wallets/apple-pay/validate-merchant`), PKPaymentToken decoding, Google Pay API v2 tokens, and high-conversion `/api/v1/payments/wallets/charge`.
- Implement Hosted Checkout Sessions: `POST /api/v1/checkout/sessions`, `GET /:sessionId`, `POST /:sessionId/expire` with 30-min TTL.
- Implement Database-level credential encryption: `gateway_configs` table with AES-256-GCM and 60-second in-memory decryption cache.
- Implement Inbound PSP Webhook Pipeline: raw body HMAC signature verification (`stripe-signature` timestamp drift check, Till HMAC, Checkout HMAC), replay deduplication, and transaction status synchronization.
- Implement Outbound Webhook Dispatcher: signed with `X-OpusPay-Signature` (HMAC-SHA256), exponential backoff retry scheduling, and dead-letter tracking.

#### Phase 4: Tokenization, Refunds & Voids
- Customer payment method tokenization: `StoredPaymentMethodEntity`, `TokensService`, `TokensController` (`POST /api/v1/payments/tokens/register`, `POST /sale`, `GET /customer/:ref`, `DELETE /:tokenId`).
- Full & partial refunds: `RefundTransactionEntity`, `RefundsService`, `RefundsController` (`POST /api/v1/payments/refunds`, `GET /refunds/:ref`).
- Enforce strict mathematical over-refund prevention concurrency guard with Redis distributed lock.
- Implement void authorization: `POST /api/v1/payments/void` for uncaptured authorizations.

#### Phase 5: Hardening, Observability & Advanced Domains
- **Prometheus Telemetry (`MetricsModule`):** Exposes `GET /metrics` in Prometheus format with transaction counters, volume by currency/gateway, cascade attempt statistics, and decline code breakdowns.
- **Health Probes (`HealthController`):** Dual Kubernetes probes (`GET /health/live`, `GET /health/ready`) checking DB connectivity, Redis latency, and memory allocations.
- **Double-Entry General Ledger DDD (`LedgerModule`):** `JournalEntryAggregate` enforcing mathematical equality between Debits and Credits ($\sum \text{Debits} = \sum \text{Credits}$), `PostingLine` Value Object, `LedgerRepositoryPort` (DIP), and payouts (`/api/v1/ledger/accounts/:accountCode/payouts`).
- **Subscriptions & Recurring Engine DDD (`SubscriptionsModule`):** `SubscriptionAggregate`, `BillingCycle` Value Object, and Strategy Pattern for `ExponentialBackoffDunningStrategy` with automated past-due state transitions and renewal triggers (`/api/v1/subscriptions/*`).
- **Disputes & Fraud Mitigation DDD (`DisputesModule`):** `DisputeAggregate` supporting instant pre-alert refund deflection (Ethoca/Verifi via `/api/v1/disputes/alerts`) and automatic EMV 3DS liability shift evidence compilation (`/api/v1/disputes/:id/evidence`).
- **OpenAPI & Swagger Documentation:** 100% interactive schema coverage served at `http://localhost:3000/docs`.

