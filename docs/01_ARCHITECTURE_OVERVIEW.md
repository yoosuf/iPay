# 01 — Architecture Overview: Enterprise Modular Monolith

## 1. Architectural Philosophy: Enterprise Modular Monolith

**HS Payment Services** (`hs_payment_engine`) is architected as an **Enterprise-Grade Modular Monolith** adhering to Domain-Driven Design (DDD) and Hexagonal Architecture (Ports & Adapters) principles.

### Why an Enterprise Modular Monolith?
In hyper-critical financial systems (payment processing, double-entry ledgering, commission splits, and recurring billing), premature distributed microservices introduce severe hazards: distributed transaction failures, network latency hops, split-brain race conditions, and heavy operational overhead.

The Modular Monolith provides:
1. **Single Deployment Unit**: One CI/CD artifact, unified Docker container, zero inter-service network latency, and shared PostgreSQL connection pools.
2. **Strict Module Encapsulation**: Each domain module is an isolated bounded context. Modules communicate exclusively through **Public Service Contracts** or in-process **Domain Events**. Reaching into another module's private database entities or internal classes is forbidden.
3. **Seamless Microservice Extraction Path**: If throughput demands scale independently (e.g. high-volume Webhooks or Smart Routing), any module can be extracted into an independent microservice with zero business logic rewrites by replacing the in-process `EventEmitter2` with an external broker (Kafka, RabbitMQ, or Google Cloud Pub/Sub).

```mermaid
graph TD
    subgraph DrivingAdapters["Driving Adapters (Inbound / Client Layer)"]
        HTTP["REST API Controllers (/api/v1/*)"]
        WH_IN["Inbound Webhook Listeners (Raw HMAC)"]
        HEALTH["Readiness & Liveness Probes (/health/*)"]
        SWAGGER["OpenAPI 3.0 Documentation (/docs)"]
    end

    subgraph ModularMonolith["HS Payment Engine — Modular Monolith Kernel"]
        subgraph TenancyContext["1. Tenancy & Security Context"]
            ALS["AsyncLocalStorage Tenant Scoping"]
            AUTH["API Key & Credentials Guard"]
        end

        subgraph PaymentContext["2. Payments & Orchestration Context"]
            CHARGE["Charges Controller & FSM"]
            IDEMP["Distributed Redlock Idempotency"]
        end

        subgraph RoutingContext["3. Smart Routing & Cascade Context"]
            BIN["BIN Lookup & Intelligence"]
            RULES["Least-Cost Geo Rules Engine"]
            CASCADE["Multi-Acquirer Cascading Orchestrator"]
            CIRCUIT["Acquirer Circuit Breakers"]
        end

        subgraph GatewayContext["4. Gateways & PSP Adapter Context"]
            FACTORY["Payment Gateway Factory (Dynamic Registry)"]
            STRIPE["Stripe Adapter"]
            PAYPAL["PayPal Adapter"]
            CKO["Checkout.com Adapter"]
            NUVEI["Nuvei Adapter"]
            CCBILL["CCBill High-Conversion Adapter"]
            APM["Pix / APM Rails"]
            CRYPTO["Crypto Rails (USDT/USDC)"]
            DYNAMIC["Dynamic Runtime PSPs"]
        end

        subgraph LedgerContext["5. Ledger & Commission Context"]
            DOUBLE_ENTRY["Double-Entry General Ledger"]
            COMMISSION["80/20 OnlyFans Commission Engine"]
            PAYOUTS["Creator Mass Payout Rails"]
        end

        subgraph SubscriptionsContext["6. Subscriptions & Billing Context"]
            RECURRING["Recurring Plans & Schedules"]
            DUNNING["Smart Dunning Engine (Soft Decline Retries)"]
        end

        subgraph DisputesContext["7. Disputes & Risk Context"]
            PRE_ALERT["Ethoca / Verifi Alert Deflection"]
            SHIFT3DS["3DS2 Dynamic Liability Shift"]
            REPRESENT["Dispute Evidence Representment"]
        end

        subgraph WebhooksContext["8. Webhooks & Notification Context"]
            HMAC["Raw HMAC Cryptographic Verification"]
            OUTBOUND["Reliable Outbound Event Dispatcher"]
        end

        EVENT_BUS(("In-Process Domain Event Bus (EventEmitter2)"))
    end

    subgraph DataStorage["Enterprise Data & Cache Tier"]
        DB[(PostgreSQL 16 Multi-Tenant ACID Storage)]
        REDIS[(Redis 7 Redlock & Idempotency Cache)]
    end

    DrivingAdapters --> PaymentContext
    DrivingAdapters --> SubscriptionsContext
    DrivingAdapters --> LedgerContext
    DrivingAdapters --> DisputesContext
    DrivingAdapters --> WebhooksContext

    PaymentContext --> RoutingContext
    RoutingContext --> GatewayContext

    PaymentContext -.->|emits payment.captured| EVENT_BUS
    PaymentContext -.->|emits payment.declined| EVENT_BUS
    SubscriptionsContext -.->|emits subscription.billed| EVENT_BUS
    DisputesContext -.->|emits dispute.opened| EVENT_BUS

    EVENT_BUS -.->|listens| LedgerContext
    EVENT_BUS -.->|listens| WebhooksContext

    TenancyContext --- ModularMonolith
    ModularMonolith <--> DB
    ModularMonolith <--> REDIS
```

---

## 2. Bounded Contexts & Module Boundary Matrix

| Module | Core Responsibility | Public API / Contracts | Emitted Domain Events | Subscribed Domain Events |
| :--- | :--- | :--- | :--- | :--- |
| **`TenancyModule`** | Tenant isolation, merchant account registry, `AsyncLocalStorage` context propagation, AES-256-GCM. | `TenancyService`, `TenancyContextService` | None | None |
| **`PaymentsModule`** | Payment charges, digital wallets, terminals, checkout sessions, customer tokenization, voids, full/partial refunds, distributed idempotency, lifecycle FSM. | `ChargesController`, `WalletsController`, `TerminalsController`, `CheckoutSessionsController`, `TokensController`, `RefundsController`, `PaymentTransactionRepositoryPort` | `transaction.initiated`, `transaction.captured`, `transaction.declined`, `transaction.cascaded`, `transaction.refunded`, `transaction.voided`, `payment_method.tokenized` | None |
| **`RoutingModule`** | BIN lookup, card brand detection, dynamic acquirer routing, circuit breakers, auto-cascades. | `CascadingOrchestratorService`, `SmartRoutingService`, Strategy rules | None | None |
| **`GatewaysModule`** | Pluggable PSP drivers (`IPaymentGatewayAdapter`), dynamic provider registration, normalized errors. | `PaymentGatewayFactory`, adapters, `GatewayConfigService` | None | None |
| **`LedgerModule`** | Double-entry accounting, 80/20 platform commission splits, creator wallet balances, payouts. | `LedgerService`, `LedgerController`, `JournalEntryAggregate`, `LedgerRepositoryPort` | `ledger.journal-entry.created`, `ledger.payout.disbursed` | `payment.captured`, `payment.refunded` |
| **`SubscriptionsModule`** | Recurring billing schedules, subscription plans, grace periods, dunning retry schedules. | `SubscriptionsService`, `SubscriptionsController`, `SubscriptionAggregate`, `SubscriptionRepositoryPort` | `subscription.created`, `subscription.renewed`, `subscription.past_due`, `subscription.unpaid`, `subscription.canceled` | None |
| **`DisputesModule`** | Ethoca/Verifi pre-chargeback alerts, 3DS2 liability shift tracking, arbitration evidence. | `DisputesService`, `DisputesController`, `DisputeAggregate`, `DisputeRepositoryPort` | `dispute.ingested`, `dispute.defused_by_refund`, `dispute.evidence_submitted`, `dispute.resolved` | None |
| **`WebhooksModule`** | Inbound raw body HMAC signature verification, replay protection, outbound webhooks. | `WebhooksService`, `WebhooksController` | None | `payment.captured`, `payment.declined`, `dispute.opened` |
| **`MetricsModule`** | Prometheus telemetry exporter (`GET /metrics`), golden signals, decline rates, volume by gateway. | `MetricsService`, `MetricsController` | None | `payment.captured`, `payment.declined`, `payment.refunded` |


---

## 3. Decoupled In-Process Communication

In our Modular Monolith, modules do not import each other's private services or entities unless explicitly exposed as a public API:
1. **Synchronous Core Flow**: `PaymentsModule` $\to$ `RoutingModule` $\to$ `GatewaysModule` executes synchronously within the request lifecycle to capture funds and cascade across acquirers in sub-second latency.
2. **Asynchronous Side-Effects via Domain Events**: When payment funds are captured, `CascadingOrchestratorService` emits `PaymentCapturedEvent`.
   - `PaymentLedgerListener` receives `PaymentCapturedEvent` and commits balanced double-entry ledger entries ($80 creator credit, $20 platform credit, $100 gateway clearing debit).
   - `WebhookDispatchListener` receives `PaymentCapturedEvent` and schedules an outbound webhook to the merchant application.
   - **Zero Circular Dependencies**: `PaymentsModule` does not know `LedgerModule` exists.

---

## 4. Domain-Driven Design (DDD) & SOLID Foundations

To ensure enterprise-grade maintainability, testability, and decoupling, the platform enforces strict DDD patterns and SOLID principles across core modules:

### A. Domain-Driven Design (DDD) Artifacts
1. **Value Objects (`src/modules/payments/domain/value-objects/`)**:
   - `Money`: Immutable value object ensuring mathematical precision, non-negative bounds, currency matching invariants, and minor-unit conversions (cents/JPY).
   - `TransactionReference`: Validates merchant reference formats, prevents malformed strings, and enforces uniqueness contracts.
   - `CardSummaryVO`: PCI-DSS SAQ-A compliant representation of payment instruments (brand, masked `last4`, expiry, and digital wallet metadata).
2. **Aggregate Root (`PaymentTransactionAggregate`)**:
   - Maintains all transaction invariants and encapsulates the transaction state machine (INITIATED $\to$ PENDING $\to$ CAPTURED / DECLINED / FAILED).
   - Records cascade attempts immutably.
   - Dispatches decoupled domain events (`TransactionInitiatedDomainEvent`, `TransactionCapturedDomainEvent`, `TransactionDeclinedDomainEvent`, `TransactionCascadedDomainEvent`).
3. **Repository Ports & Adapters (`IPaymentTransactionRepository`)**:
   - Isolates pure domain logic from database persistence details.
   - TypeORM adapter (`TypeOrmPaymentTransactionRepository`) handles mapping between PostgreSQL entities and domain aggregates.

### B. SOLID Principles in Action
- **Single Responsibility Principle (SRP)**: Distinct layers for routing rules, acquirer drivers, circuit breakers, and payment orchestration.
- **Open/Closed Principle (OCP)**: 
  - `SmartRoutingService` refactored to the **Strategy Pattern** via `IRoutingRuleStrategy`. New routing policies (e.g. VIP routing, volume tiers) can be added without editing core evaluation loops.
  - Pluggable gateway adapters implement `IPaymentGatewayAdapter`. Adding a new acquirer requires zero changes to existing adapters.
- **Liskov Substitution Principle (LSP)**: All payment adapters (`Stripe`, `Till`, `Checkout`, `Nuvei`, `CCBill`, `Pix`, `Crypto`, `Mock`) conform to `IPaymentGatewayAdapter` contracts and normalize errors to `NormalizedErrorCode`.
- **Interface Segregation Principle (ISP)**: Granular interfaces for POS terminals, digital wallets, and webhooks.
- **Dependency Inversion Principle (DIP)**: Application logic depends on abstractions (`IPaymentTransactionRepository`, `IPaymentGatewayAdapter`) injected via NestJS dependency injection.

---

## 5. Financial Consistency & Double-Entry Integrity

The Modular Monolith enforces absolute financial integrity:
- **No Floating Balances**: Balances are calculated by summing immutable debit and credit entries.
- **Atomic Double-Entry**: Every transaction record creates matching debits and credits:
  $$\sum \text{Debits} = \sum \text{Credits}$$
- **PostgreSQL ACID Transactions**: All journal updates execute inside `dataSource.transaction()` locks, guaranteeing that a balance can never be credited without a corresponding debit.

---

## 6. Database-Level Encrypted Provider Credentials (Zero-Secret .env)

All PSP API keys, secrets, and merchant identifiers are stored securely at the database level in the `gateway_configs` table:
- **AES-256-GCM Encryption**: High-security encryption at rest with unique 12-byte IV and 16-byte authentication tag per credential.
- **60s In-Memory Decryption Cache**: Sub-millisecond latency for high-throughput transactions with automatic cache eviction on configuration updates.
- **Zero Raw Secrets in Environment**: Developer `.env` files contain only infrastructure connections and the master encryption key (`ENCRYPTION_MASTER_KEY`).

---

## 7. Technology Stack Summary

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Monolith Runtime** | NestJS 10.x, Node.js 20+ LTS, TypeScript 5.4 | Enterprise modularity, DI, strict typing |
| **Event Bus** | `@nestjs/event-emitter` (EventEmitter2) | Decoupled in-process asynchronous domain events |
| **Primary Database** | PostgreSQL 16 (TypeORM 0.3) | ACID transactional multi-tenant storage |
| **Distributed Caching & Locks** | Redis 7.x (IORedis, Redlock) | Concurrency lock, 24h idempotency replay cache |
| **Security & Auditing** | AES-256-GCM, HMAC-SHA256, RFC 7807 | PCI-DSS SAQ-A compliance, standard errors |
| **Observability** | Pino JSON logging, Swagger OpenAPI 3.0 | Structured logging, real-time documentation |
| **Container & Cloud** | Docker Multi-stage, Kubernetes (HPA, RollingUpdate) | Cloud-agnostic high availability (AWS, GCP, Azure) |
