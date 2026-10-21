# 06 — Implementation Roadmap & Project Structure

## 1. Canonical Universal NestJS Project Layout

The codebase follows NestJS modular architecture with domain-driven boundaries, structured to power any consuming application:

```text
ox_payment_service/
├── .github/
│   └── workflows/ci.yml           # GitHub Actions CI/CD test & build pipeline
├── docker/
│   ├── Dockerfile                 # Multi-stage production container
│   └── docker-compose.yml         # Local Postgres 16 + Redis 7 stack
├── docs/                          # Comprehensive AI Architecture Specifications
├── scripts/
│   └── setup-agentic-worktrees.sh # Git worktree setup for parallel agent development
├── src/
│   ├── app.module.ts              # Root composition module
│   ├── main.ts                    # Bootstrap entrypoint (Fastify/Express, Swagger, RawBody)
│   │
│   ├── common/                    # Shared cross-cutting concerns
│   │   ├── constants/             # Standard error codes, currencies, channels
│   │   ├── decorators/            # @CurrentUser(), @TenantContext()
│   │   ├── filters/               # HttpExceptionFilter (RFC 7807 Problem Details)
│   │   ├── guards/                # ApiKeyGuard, JwtAuthGuard, WebhookSignatureGuard
│   │   ├── interceptors/          # IdempotencyInterceptor, PinoLoggingInterceptor
│   │   ├── middleware/            # RawBodyMiddleware (for webhook signature checks)
│   │   └── utils/                 # AES-256-GCM encryption helpers
│   │
│   ├── config/                    # Environment & configuration validation (Joi/Zod)
│   │   ├── app.config.ts
│   │   ├── database.config.ts
│   │   └── redis.config.ts
│   │
│   ├── database/                  # ORM entities, migrations, and seeds
│   │   ├── entities/              # Tenant, Merchant, Transaction, RoutingRule, etc.
│   │   ├── migrations/            # Version-controlled TypeORM migrations
│   │   └── data-source.ts         # TypeORM CLI DataSource configuration
│   │
│   └── modules/                   # Feature modules
│       ├── auth/                  # API Key & OAuth2 client credential resolution
│       ├── tenants/               # Tenant, Merchant, MerchantAccount management
│       ├── routing/               # Smart Routing & Cascading Engine
│       │   ├── bin-lookup.service.ts
│       │   ├── smart-routing.service.ts
│       │   ├── cascading-orchestrator.service.ts
│       │   └── circuit-breaker.service.ts
│       ├── payments/              # Core Payment Orchestration & State Machine
│       │   ├── domain/            # Pure domain models (Transaction, Refund, Token)
│       │   ├── application/       # Use cases (ProcessCharge, ProcessRefund, Capture)
│       │   ├── dto/               # Strict class-validator DTOs
│       │   └── controllers/       # ChargesController, TerminalsController, TokensController
│       ├── gateways/              # Pluggable PSP Adapters
│       │   ├── interfaces/        # IPaymentGatewayAdapter, Gateway DTOs
│       │   ├── factory/           # PaymentGatewayFactory
│       │   └── adapters/
│       │       ├── stripe/        # Stripe adapter
│       │       ├── checkout/      # Checkout.com adapter
│       │       ├── nuvei/         # Nuvei global adapter
│       │       ├── ccbill/        # CCBill high-conversion adapter
│       │       ├── till/          # Till Payments POS adapter
│       │       ├── pix/           # Pix instant rail adapter
│       │       ├── crypto/        # USDT/USDC stablecoin rail adapter
│       │       └── mock/          # Deterministic mock adapter for tests
│       ├── webhooks/              # Inbound PSP Webhook receiver & validator
│       └── queues/                # BullMQ background workers (Outbound callbacks)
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

### Phase Details

#### Phase 1: Project Foundation & Clean Architecture
- Scaffold NestJS with TypeScript strict mode.
- Establish Docker Compose for local PostgreSQL + Redis.
- Define `IPaymentGatewayAdapter` and build `MockGatewayAdapter` for offline testing.

#### Phase 2: Multi-Tenancy, Smart Routing & Core Processing
- Implement `ApiKeyGuard` and request-scoped `AsyncLocalStorage` tenant context.
- Implement Smart Routing Engine with BIN analysis and real-time cascading.
- Build Redis-backed distributed lock `IdempotencyInterceptor`.
- Implement `POST /api/v1/payments/charges` and `POST /api/v1/payments/terminals/sale`.

#### Phase 3: Hosted Web Checkout, APMs & Webhooks
- Implement `POST /api/v1/payments/checkout/sessions` for web/mobile payments.
- Build HMAC-SHA256 signature verification for inbound PSP webhooks with raw body retention.
- Implement asynchronous BullMQ worker to dispatch outbound callbacks to client applications with exponential backoff.

#### Phase 4: Tokenization, Refunds & Un-blockable Rails
- Implement card tokenization endpoints (`register`, `tokens/sale`, `revoke`).
- Implement full and partial refund state transitions with strict over-refund prevention.
- Add instant local bank rails (Pix) and crypto stablecoin fallback rails (USDT).

#### Phase 5: Hardening & Production Readiness
- Complete `@nestjs/swagger` annotations for 100% interactive OpenAPI coverage.
- Stress test idempotency and concurrent requests under high load.
- Configure health checks (`/health/live`, `/health/ready`), circuit breakers, and Prometheus metrics.
