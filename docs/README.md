# NestJS Payment Service — AI Specification & Solution Architecture

Welcome to the AI Specification and Architecture Suite for the modern **NestJS Payment Microservice** (OpusPay NextGen).

## 1. Executive Summary

This specification defines a dedicated, standalone **Payment Service** built with [NestJS](https://nestjs.com/) and TypeScript. Unlike monolithic architectures that couple portal administration, internal user management, and front-end rendering into the payment pipeline, this solution adheres strictly to the **Single Responsibility Principle**: **it is solely a high-performance, resilient payment engine**.

### Core Value Proposition
- **Decoupled & Standalone:** Exclusively handles payment processing, gateway routing, tokenization, device terminals, refunds, and webhooks.
- **Provider-Agnostic (Hexagonal Architecture):** Pluggable Payment Gateway Adapters (e.g., Till, Payrix, Stripe, Square, Adyen) behind a standardized domain interface.
- **Enterprise Reliability:** Built-in distributed idempotency (Redis/DB locks), resilient webhook dispatching, and transaction state machines.
- **Multi-Tenant & Multi-Merchant First:** Scoped routing rules, merchant credentials, and multi-currency ledger support.
- **Developer Experience:** Strict TypeScript types, OpenAPI / Swagger generation, Docker-first containerization, and zero legacy bloat.

---

## 2. Specification Document Map

| Document | Purpose & Key Topics |
|---|---|
| [01_ARCHITECTURE_OVERVIEW.md](01_ARCHITECTURE_OVERVIEW.md) | High-level architecture, C4 container & component diagrams, Hexagonal (Ports & Adapters) design, tech stack. |
| [02_DOMAIN_MODEL_AND_DATABASE_SCHEMA.md](02_DOMAIN_MODEL_AND_DATABASE_SCHEMA.md) | Core domain entities, transaction state machines, ER diagrams, TypeORM/Prisma schema definitions. |
| [03_PAYMENT_GATEWAY_ADAPTER_SPEC.md](03_PAYMENT_GATEWAY_ADAPTER_SPEC.md) | Unified `IPaymentGatewayAdapter` interface, driver lifecycle, Till/Payrix/Stripe mappings, error normalization. |
| [04_API_SPECIFICATION.md](04_API_SPECIFICATION.md) | Merchant-facing REST endpoints, idempotency semantics, OpenAPI/Swagger schemas, error responses (RFC 7807). |
| [05_SECURITY_AUTHENTICATION_AND_TENANCY.md](05_SECURITY_AUTHENTICATION_AND_TENANCY.md) | OAuth2/API Key authentication, multi-tenant resolution, PCI-DSS compliance scope, tokenization & encryption. |
| [06_IMPLEMENTATION_ROADMAP_AND_PROJECT_STRUCTURE.md](06_IMPLEMENTATION_ROADMAP_AND_PROJECT_STRUCTURE.md) | Canonical NestJS directory structure, modular boundaries, phased implementation plan, testing strategy. |
| [07_GLOBAL_PAYMENT_ORCHESTRATION_AND_SMART_ROUTING.md](07_GLOBAL_PAYMENT_ORCHESTRATION_AND_SMART_ROUTING.md) | Global multi-acquirer cascading, BIN domestic routing, circuit breakers, APMs (Pix/UPI), and Crypto rails. |

---

## 3. High-Level System Context

```mermaid
flowchart TB
    subgraph Clients["Consumers"]
        POS["POS / Terminal Systems<br/>(Card-Present)"]
        ECOM["E-Commerce / ByondPro<br/>(Web & Hosted Checkout)"]
        WIDGET["Donation & Invoicing Widgets<br/>(Hosted Sessions / QR)"]
    end

    subgraph Service["NestJS Payment Service (ox_payment_engine)"]
        API["REST API Surface<br/>(NestJS Controllers + Swagger)"]
        AUTH["Auth & Multi-Tenant Guard<br/>(API Key / OAuth2 Bearer)"]
        CORE["Payment Orchestration Core<br/>(State Machine, Idempotency)"]
        ROUTER["Gateway Routing Engine<br/>(Tenant Rules, Currency, Fallbacks)"]
        ADAPTERS["Gateway Adapters Layer<br/>(Till, Payrix, Stripe, Square)"]
        QUEUES["Async Job Worker & Dispatcher<br/>(BullMQ / Redis)"]
    end

    subgraph Storage["Data & Cache Layer"]
        DB[(PostgreSQL / MySQL<br/>Transactions & Tenants)]
        CACHE[(Redis<br/>Idempotency, Locks, Queues)]
    end

    subgraph ExternalPSPs["External Payment Providers"]
        TILL["Till Payments"]
        PAYRIX["Payrix Gateway"]
        STRIPE["Stripe / Others"]
    end

    POS -->|OAuth2 / API Key| API
    ECOM -->|OAuth2 / API Key| API
    WIDGET -->|Signed Session Token| API

    API --> AUTH
    AUTH --> CORE
    CORE <--> CACHE
    CORE <--> DB
    CORE --> ROUTER
    ROUTER --> ADAPTERS
    ADAPTERS --> ExternalPSPs
    ExternalPSPs -->|Webhooks| API
    CORE --> QUEUES
    QUEUES -->|Outbound Callbacks| ECOM
```

---

## 4. Key Tenets & Non-Goals

### Tenets
1. **Zero Monolith Leakage:** Do not couple back-office staff management, billing invoices, or presentation UI into this service.
2. **Normalized Gateway Abstraction:** The rest of the platform speaks one universal payment schema; adapters translate to/from PSP payloads.
3. **Fail-Safe & Idempotent:** Any transient network issue or duplicate retry must yield deterministic outcomes without double-charging.
4. **Audit Trail:** Every state change, authorization, capture, void, and refund is immutable in the transaction log.

### Non-Goals
- **No Portal UI:** Staff back-office views belong in an external administration portal that queries this service via REST.
- **No Direct Cardholder Data (CHD) Storage:** Zero raw credit card PAN or CVV storage (PCI-DSS SAQ-A / SAQ-A-EP compliance via tokenization/hosted fields).
