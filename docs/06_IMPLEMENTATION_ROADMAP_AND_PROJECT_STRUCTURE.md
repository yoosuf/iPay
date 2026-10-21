# 06 — Implementation Roadmap & Project Structure

## 1. Canonical NestJS Project Layout

The codebase follows NestJS modular architecture with domain-driven boundaries:

```text
ox_payment_service/
├── .github/
│   └── workflows/ci.yml           # GitHub Actions / Bitbucket pipeline
├── docker/
│   ├── Dockerfile
│   └── docker-compose.yml         # Local Postgres + Redis stack
├── docs/
│   └── ai_spec/                   # AI Specifications (This documentation set)
├── src/
│   ├── app.module.ts              # Root composition module
│   ├── main.ts                    # Bootstrap entrypoint (Fastify/Express, Swagger, Validation)
│   │
│   ├── common/                    # Shared cross-cutting concerns
│   │   ├── constants/
│   │   ├── decorators/            # @CurrentUser(), @TenantContext()
│   │   ├── filters/               # HttpExceptionFilter (RFC 7807)
│   │   ├── guards/                # ApiKeyGuard, JwtAuthGuard
│   │   ├── interceptors/          # IdempotencyInterceptor, LoggingInterceptor
│   │   ├── middleware/            # RawBodyMiddleware (for webhook signature checks)
│   │   └── utils/
│   │
│   ├── config/                    # Environment & configuration validation (Joi/Zod)
│   │   ├── app.config.ts
│   │   ├── database.config.ts
│   │   └── redis.config.ts
│   │
│   ├── database/                  # ORM entities, migrations, and seeds
│   │   ├── migrations/
│   │   └── data-source.ts
│   │
│   └── modules/                   # Feature modules
│       ├── auth/                  # API Key & OAuth2 client credential resolution
│       ├── tenants/               # Tenant, Merchant, MerchantAccount entities & services
│       ├── payments/              # Core Payment Orchestration & State Machine
│       │   ├── domain/            # Pure domain models (Transaction, Refund, Token)
│       │   ├── application/       # Use cases (ProcessSale, ProcessRefund, Capture)
│       │   ├── dto/               # Strict class-validator DTOs
│       │   └── controllers/       # TerminalsController, WebPayController, TokensController
│       ├── gateways/              # Pluggable PSP Adapters
│       │   ├── interfaces/        # IPaymentGatewayAdapter, Gateway DTOs
│       │   ├── factory/           # PaymentGatewayFactory
│       │   └── adapters/
│       │       ├── till/          # Till Payments adapter
│       │       ├── payrix/        # Payrix adapter
│       │       ├── stripe/        # Stripe adapter
│       │       └── mock/          # Mock adapter for tests
│       ├── webhooks/              # Inbound PSP Webhook receiver & validator
│       └── queues/                # BullMQ background workers (Outbound callbacks)
└── test/
    ├── unit/                      # Fast unit tests
    └── e2e/                       # Full flow e2e tests using Testcontainers
```

---

## 2. Phased Implementation Roadmap

```mermaid
gantt
    title NestJS Payment Service Implementation Phases
    dateFormat  YYYY-MM-DD
    section Phase 1: Foundation
    Scaffold NestJS & Docker Environment       :p1_1, 2026-11-01, 3d
    DB Schema, Migrations & Redis Setup         :p1_2, after p1_1, 4d
    Hexagonal Gateway Interface & Mock Adapter :p1_3, after p1_2, 3d
    section Phase 2: Core Processing
    Auth & Multi-Tenant Scoping Guards         :p2_1, after p1_3, 4d
    Card-Present Terminal Sale (Till Adapter)  :p2_2, after p2_1, 5d
    Idempotency Interceptor (Redis Redlock)    :p2_3, after p2_2, 3d
    section Phase 3: Web & Webhooks
    Hosted Web Pay Checkout Sessions           :p3_1, after p2_3, 4d
    Inbound Webhook Verification & Processing   :p3_2, after p3_1, 4d
    BullMQ Outbound Callback Dispatcher        :p3_3, after p3_2, 3d
    section Phase 4: Tokens & Refunds
    Tokenization & Saved Card Payments         :p4_1, after p3_3, 4d
    Refunds & Partial Reversals                :p4_2, after p4_1, 3d
    section Phase 5: Hardening
    OpenAPI Documentation & Client SDKs        :p5_1, after p4_2, 3d
    End-to-End Test Suite & Performance Tests   :p5_2, after p5_1, 4d
```

### Phase Details

#### Phase 1: Project Foundation & Clean Architecture
- Scaffold NestJS with TypeScript strict mode.
- Establish Docker Compose for local PostgreSQL + Redis.
- Define `IPaymentGatewayAdapter` and build `MockGatewayAdapter` for offline testing.

#### Phase 2: Multi-Tenancy & Card-Present Terminal Payments
- Implement `ApiKeyGuard` and request-scoped `TenantContext`.
- Implement `POST /api/v1/payments/terminals/sale` and connect `TillGatewayAdapter`.
- Build Redis-backed distributed lock `IdempotencyInterceptor`.

#### Phase 3: Hosted Web Checkout & Webhook Pipeline
- Implement `POST /api/v1/payments/checkout/sessions` for web/QR payments.
- Build HMAC-SHA256 signature verification for inbound PSP webhooks.
- Implement asynchronous BullMQ worker to dispatch outbound callbacks to integrators with exponential backoff.

#### Phase 4: Tokenization & Refunds
- Implement card tokenization endpoints (`register`, `token-pay`, `revoke`).
- Implement full and partial refund state transitions with strict over-refund prevention.

#### Phase 5: Hardening & Production Readiness
- Complete `@nestjs/swagger` annotations for 100% interactive OpenAPI coverage.
- Stress test idempotency and concurrent requests.
- Configure health checks (`/health/live`, `/health/ready`) and Prometheus metrics.
