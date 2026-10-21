# 01 — Architecture Overview

## 1. Architectural Philosophy: Hexagonal (Ports & Adapters)

The NestJS Payment Service is structured around **Clean / Hexagonal Architecture** principles. The domain model and business rules (payment orchestration, routing logic, state machines) remain isolated from external infrastructure dependencies (specific payment gateways, relational databases, caching systems, HTTP transports).

```mermaid
graph TD
    subgraph DrivingAdapters["Driving Adapters (Inbound)"]
        HTTP["NestJS HTTP REST Controllers"]
        WH["Inbound Webhook Listeners"]
        CLI["CLI & Health Probes"]
    end

    subgraph Ports["Application Boundary (Ports)"]
        IPayUseCase["Payment Use Cases / Commands"]
        IRefundUseCase["Refund Use Cases"]
        ITokenUseCase["Tokenization Use Cases"]
        IGatewayPort["Payment Gateway Port (IPaymentGatewayAdapter)"]
        IRepoPort["Persistence Port (ITransactionRepository)"]
        IEventPort["Event Dispatcher Port (IOutboundNotifier)"]
    end

    subgraph DomainCore["Domain Core (Pure Business Logic)"]
        TX["Transaction Aggregate"]
        SM["Payment State Machine"]
        RULE["Routing Rules Engine"]
        VAL["Domain Validators & Value Objects"]
    end

    subgraph DrivenAdapters["Driven Adapters (Outbound / Infrastructure)"]
        TILL["Till Adapter"]
        PAYRIX["Payrix Adapter"]
        STRIPE["Stripe Adapter"]
        SQL["Relational DB (PostgreSQL / MySQL)"]
        REDIS["Redis (Distributed Locks & Queues)"]
        BULL["BullMQ Outbound Worker"]
    end

    DrivingAdapters --> Ports
    Ports --> DomainCore
    DomainCore --> Ports
    Ports --> DrivenAdapters
```

### Architectural Boundaries
1. **Domain Core (`src/modules/payments/domain`):**
   - Pure domain models (`PaymentTransaction`, `PaymentIntent`, `Refund`, `CustomerToken`).
   - Finite State Machines for transaction lifecycle transitions.
   - Zero framework or PSP-specific imports.
2. **Application Services (`src/modules/payments/application`):**
   - Orchestrates use cases (`AuthorizePaymentUseCase`, `CapturePaymentUseCase`, `ProcessRefundUseCase`).
   - Handles distributed transaction locking via Redis before invoking gateways.
   - Enforces idempotency via `IdempotencyService`.
3. **Infrastructure & Adapters (`src/modules/gateways` & `src/infrastructure`):**
   - Implementations of `IPaymentGatewayAdapter` for Till, Payrix, Stripe, Square.
   - Persistence repositories using TypeORM / Prisma.
   - Redis-backed distributed locks and BullMQ asynchronous queues.

---

## 2. Technology Stack Selection

| Component | Selected Technology | Justification |
|---|---|---|
| **Runtime & Language** | Node.js 20+ LTS, TypeScript 5.x | Strict type safety, high I/O throughput, active ecosystem. |
| **Framework** | NestJS 10.x | Enterprise modularity, native dependency injection, decorators, robust testability. |
| **HTTP Layer** | Express (or Fastify adapter) | High throughput, standard middleware compatibility. |
| **Database ORM** | TypeORM or Prisma | Declarative schema management, robust migration tooling, connection pooling. |
| **Primary Database** | PostgreSQL 16 (or MySQL 8) | ACID compliance, transactional integrity, JSONB support for gateway payload audit logs. |
| **Caching & Locking** | Redis 7.x (IORedis / Redlock) | Millisecond-level distributed locks for idempotency and transaction concurrency control. |
| **Job Queue** | BullMQ | Redis-backed distributed queues for reliable outbound callback retries and background polling. |
| **Validation & Serialization** | `class-validator` & `class-transformer` | Strict DTO validation and declarative schema sanitization. |
| **API Documentation** | `@nestjs/swagger` | Code-first OpenAPI 3.0 specification auto-generation. |
| **Logging & Telemetry** | `nestjs-pino` | High-performance JSON structured logging with request correlation IDs (`x-correlation-id`). |

---

## 3. High-Level Component Topology

```mermaid
flowchart LR
    subgraph Edge["Ingress & Edge"]
        ALB["AWS ALB / Ingress Controller"]
    end

    subgraph NestApp["NestJS Payment Service (Single Deployable / Container)"]
        direction TB
        subgraph Modules["NestJS Modules"]
            AuthMod["Auth & Scoping Module"]
            PayMod["Payment Orchestration Module"]
            GatewayMod["Gateway Management Module"]
            WebhookMod["Webhook Ingestion Module"]
            QueueMod["Background Queue & Scheduler Module"]
        end
    end

    subgraph DataTier["Data & Cache Tier"]
        Redis[(Redis Cluster)]
        DB[(Primary Relational DB)]
    end

    subgraph PSPs["External Gateway APIs"]
        TillAPI["Till API"]
        PayrixAPI["Payrix API"]
        StripeAPI["Stripe API"]
    end

    ALB -->|HTTPS /api/v1/*| NestApp
    NestApp <--> Redis
    NestApp <--> DB
    GatewayMod --> TillAPI
    GatewayMod --> PayrixAPI
    GatewayMod --> StripeAPI
```

---

## 4. Payment Execution Lifecycles

### A. Synchronous Flow (e.g. Card-Present Device Pay / Immediate Token Pay)
1. **Client** initiates request with `Idempotency-Key` and `Authorization: Bearer <token>`.
2. **AuthGuard** validates token, extracts `tenantId`, `merchantId`, and allowed capabilities.
3. **IdempotencyInterceptor** claims lock in Redis:
   - If response cached: return cached response immediately.
   - If in-flight: return `409 Conflict` (Concurrent request in progress).
   - If new: acquire lock and proceed.
4. **PaymentService** loads merchant gateway configuration and resolves the active PSP adapter.
5. **PaymentService** persists `PaymentTransaction` record in `PENDING` state.
6. **GatewayAdapter** sends normalized payload to external PSP.
7. External PSP returns synchronous authorization or failure.
8. **PaymentService** updates transaction to `SUCCESS` or `FAILED`, stores raw sanitized gateway logs, releases lock, and returns normalized response.

### B. Asynchronous Flow (e.g. Hosted Web Pay / QR / Delayed Capture)
1. **Client** initiates checkout session (`POST /api/v1/payments/web-pay/init`).
2. **PaymentService** provisions a checkout session record, contacts PSP for a hosted URL or payment intent token.
3. **Client** redirects user or renders hosted fields.
4. Consumer completes checkout on PSP portal.
5. PSP pushes **Inbound Webhook** to `POST /api/v1/webhooks/:gatewayCode`.
6. **WebhookController** verifies cryptographic signature (HMAC-SHA256).
7. Webhook event is normalized and queued in BullMQ for reliable, retried state transition.
8. BullMQ worker updates `PaymentTransaction` to `SUCCESS` and enqueues an outbound callback to the originating merchant system (e.g. ByondPro / E-commerce).
