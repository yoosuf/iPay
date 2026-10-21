# 01 — Architecture Overview

## 1. Architectural Philosophy: Universal Hexagonal (Ports & Adapters)

The Universal Payment Service is structured around **Clean / Hexagonal Architecture** principles. The domain model and business rules (payment orchestration, smart routing, cascading fallbacks, state machines) remain strictly isolated from external infrastructure dependencies (specific payment gateways, relational databases, caching systems, HTTP transports, and consuming client applications).

```mermaid
graph TD
    subgraph DrivingAdapters["Driving Adapters (Inbound / Universal Clients)"]
        HTTP["Universal REST API Controllers (/api/v1/payments/*)"]
        WH["Inbound PSP Webhook Ingestion Listeners"]
        SESSION["Hosted Checkout & Ephemeral Widget Tokens"]
        HEALTH["Health, Telemetry & Prometheus Probes"]
    end

    subgraph Ports["Application Boundary (Ports)"]
        IPayUseCase["Payment Use Cases (Sale, Auth, Capture, Void)"]
        IRouteUseCase["Smart Routing & Cascading Engine"]
        IRefundUseCase["Refund & Reversal Use Cases"]
        ITokenUseCase["Card Tokenization & Stored Payment Methods"]
        IGatewayPort["Unified Gateway Port (IPaymentGatewayAdapter)"]
        IRepoPort["Persistence Port (Multi-Tenant Repositories)"]
        IEventPort["Event Dispatcher Port (BullMQ Outbound Notifier)"]
    end

    subgraph DomainCore["Domain Core (Pure Business Logic)"]
        TX["Transaction Aggregate & Lifecycle FSM"]
        RULE["Dynamic Routing & BIN Rules Engine"]
        CASCADE["Multi-Acquirer Cascading State Machine"]
        BREAKER["Acquirer Circuit Breakers & Health Matrix"]
        VAL["Payment Value Objects & Data Validators"]
    end

    subgraph DrivenAdapters["Driven Adapters (Outbound / Infrastructure)"]
        ACQ["Card Acquirers (Checkout, Nuvei, Stripe, CCBill, Segpay, Till)"]
        APM["Local Instant Rails (Pix, UPI, iDEAL, SEPA)"]
        CRYPTO["Web3 / Crypto Rails (USDT TRC20/Polygon, USDC)"]
        SQL["Relational DB (PostgreSQL 16 Multi-Tenant)"]
        REDIS["Redis 7 (Redlock Mutex, Idempotency Cache, Circuit Breaker)"]
        BULL["BullMQ (Reliable Webhook & Outbound Retry Workers)"]
    end

    DrivingAdapters --> Ports
    Ports --> DomainCore
    DomainCore --> Ports
    Ports --> DrivenAdapters
```

### Architectural Boundaries
1. **Domain Core (`src/modules/payments/domain`):**
   - Pure domain models (`PaymentTransaction`, `RefundTransaction`, `StoredPaymentMethod`, `RoutingRule`).
   - Finite State Machines for transaction lifecycle transitions and cascading decisions.
   - Zero framework, ORM, or PSP-specific imports.
2. **Application Services (`src/modules/payments/application`):**
   - Orchestrates use cases (`ProcessSaleUseCase`, `SmartRoutingUseCase`, `ProcessRefundUseCase`, `TokenizeCardUseCase`).
   - Handles distributed transaction locking via Redis Redlock before invoking gateways.
   - Enforces distributed idempotency via `IdempotencyInterceptor`.
3. **Infrastructure & Adapters (`src/modules/gateways` & `src/infrastructure`):**
   - Implementations of `IPaymentGatewayAdapter` for global acquirers, high-risk/creator processors, local APMs, and crypto rails.
   - Multi-tenant persistence repositories using TypeORM / Prisma with automatic tenant scoping.
   - Redis-backed distributed locks and BullMQ asynchronous queues.

---

## 2. Technology Stack Selection

| Component | Selected Technology | Justification |
|---|---|---|
| **Runtime & Language** | Node.js 20+ LTS, TypeScript 5.x | Strict type safety, high I/O throughput, active enterprise ecosystem. |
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

## 3. Universal High-Level Component Topology

```mermaid
flowchart LR
    subgraph Consumers["Any Consuming Application"]
        App1["SaaS Platform"]
        App2["Creator / Fan App"]
        App3["E-Commerce / Store"]
        App4["POS Retail Terminal"]
    end

    subgraph Edge["Ingress & Edge"]
        ALB["Load Balancer / Cloud Ingress"]
    end

    subgraph NestApp["NestJS Payment Engine (Containerized Microservice)"]
        direction TB
        subgraph Modules["NestJS Modules"]
            AuthMod["Auth & Tenant Scoping"]
            RouteMod["Smart Routing & Cascading"]
            PayMod["Payment Orchestration Core"]
            GatewayMod["Pluggable PSP Adapters"]
            WebhookMod["Webhook Verification Engine"]
            QueueMod["BullMQ Async Dispatcher"]
        end
    end

    subgraph DataTier["Data & Cache Tier"]
        Redis[(Redis Cluster)]
        DB[(Primary PostgreSQL)]
    end

    subgraph PSPs["Global Payment Rails"]
        GlobalAcq["Card Acquirers (Stripe, Checkout, Nuvei)"]
        HighRiskAcq["High-Conversion / Creator Acquirers (CCBill, Segpay)"]
        LocalAPM["Instant Local Rails (Pix, UPI, iDEAL)"]
        CryptoRails["Crypto Rails (USDT, USDC)"]
    end

    Consumers -->|HTTPS REST API| ALB
    ALB --> NestApp
    NestApp <--> Redis
    NestApp <--> DB
    GatewayMod --> GlobalAcq
    GatewayMod --> HighRiskAcq
    GatewayMod --> LocalAPM
    GatewayMod --> CryptoRails
```

---

## 4. Universal Payment Execution Lifecycles

### A. Synchronous Flow (e.g. Card-Present Device Pay / 1-Click Saved Token Pay)
1. **Client Application** initiates request with `Idempotency-Key` and `Authorization: Bearer <token>` or `X-API-Key`.
2. **AuthGuard** validates credentials and populates `AsyncLocalStorage` with `tenantId` and `merchantAccountId`.
3. **IdempotencyInterceptor** claims distributed lock in Redis:
   - If response cached: returns exact stored response with `X-Idempotency-Replay: true`.
   - If concurrent call in-flight: returns `409 Conflict`.
   - If new: acquires 10-second Redlock mutex.
4. **SmartRoutingService** evaluates card BIN, currency, amount, risk tier, and acquirer health:
   - Selects optimal primary acquirer and builds fallback cascade chain.
5. **PaymentService** persists `PaymentTransaction` record in `PENDING` state.
6. **GatewayAdapter** sends payload to primary acquirer.
7. **Cascading Handler:**
   - If primary succeeds: transaction updates to `CAPTURED`.
   - If primary returns soft decline: instantly cascades to secondary acquirer in the fallback chain.
   - If hard decline: marks transaction `FAILED` and halts cascade.
8. Lock released, audit log persisted, normalized RFC 7807 response returned to client.

### B. Asynchronous Flow (e.g. Hosted Web Checkout / QR / APMs / Crypto)
1. **Client Application** initializes checkout session (`POST /api/v1/payments/checkout/sessions`).
2. **PaymentService** provisions checkout session, binds smart routing options, and returns hosted URL or signed client token.
3. **Consumer** completes checkout via hosted fields, bank redirect (Pix/iDEAL), or crypto wallet transfer.
4. PSP/blockchain pushes **Inbound Webhook** to `POST /api/v1/webhooks/:gatewayCode`.
5. **WebhookController** verifies cryptographic HMAC-SHA256 signature against raw body Buffer.
6. Event is deduplicated and pushed to BullMQ queue.
7. Worker updates `PaymentTransaction` to `CAPTURED` and dispatches signed outbound callback to the client application's registered webhook URL.
