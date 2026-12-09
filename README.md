# iPay Payment Services — Universal Architecture & Solution Suite

Welcome to the AI Specification and Architecture Suite for **iPay Payment Services** (`hs_payment_engine`), a modern, high-performance, and application-agnostic **Universal Payment Orchestration & Processing Engine** built with [NestJS](https://nestjs.com/) and TypeScript.

## 1. Executive Summary

Designed from the ground up to power **any application type**—including **Global Creator & Fan Platforms** (e.g., OnlyFans/Patreon-style high-conversion setups), **Enterprise SaaS & Subscriptions**, **E-Commerce & Multi-Vendor Marketplaces**, **In-Person POS Retail**, and **Mobile & Web Apps**—HS Payment Services adheres strictly to the **Single Responsibility Principle**: **it is solely an enterprise-grade, resilient, and fault-tolerant payment engine**.

### Core Value Proposition
- **100% Application Agnostic:** Standardized REST APIs, webhooks, and client tokens integrate effortlessly with any frontend, backend microservice, ERP, or mobile app.
- **"Never-Be-A-Blocker" Global Orchestration:** Real-time multi-acquirer cascading, intelligent BIN/domestic routing, and automatic failovers eliminate single-points-of-failure and maximize conversion rates.
- **Provider-Agnostic Hexagonal Architecture:** Pluggable Payment Gateway Adapters (Checkout.com, Stripe, Adyen, Nuvei, CCBill, Segpay, Till, Payrix, dLocal, etc.) behind a unified domain port (`IPaymentGatewayAdapter`).
- **Comprehensive Payment Method Coverage:** Credit/Debit Cards, Bank Debits (ACH, SEPA Instant), Regional Instant APMs (Pix, UPI, iDEAL), Mobile Wallets (Apple Pay, Google Pay), and Crypto Rails (USDT/USDC).
- **Automated Subscriptions & Split Payouts:** Built-in recurring billing, smart dunning schedules, and multi-party revenue splitting for creator platforms and marketplaces.
- **Chargeback & Fraud Shield:** Pre-auth risk scoring, dynamic 3DS2 liability shift, and pre-chargeback alerts (Ethoca/Verifi) to stay well below the 0.9% monitoring threshold.
- **Enterprise Reliability & Concurrency:** Distributed idempotency (Redis Redlock), transactional state machines, and guaranteed-delivery webhook retries (BullMQ).
- **Multi-Tenant & Multi-Merchant First:** Hierarchical isolation (Tenant -> Merchant -> MerchantAccount -> GatewayConfig) with strict database scoping and encrypted credentials.

---

## 2. The 13-Document Specification Map

| # | Document | Purpose & Key Topics |
|---|---|---|
| **01** | [01_ARCHITECTURE_OVERVIEW.md](docs/01_ARCHITECTURE_OVERVIEW.md) | High-level architecture, C4 container & component diagrams, Hexagonal (Ports & Adapters) design, tech stack. |
| **02** | [02_DOMAIN_MODEL_AND_DATABASE_SCHEMA.md](docs/02_DOMAIN_MODEL_AND_DATABASE_SCHEMA.md) | Universal domain entities, transaction state machines, ER diagrams, PostgreSQL 16 DDL, and indexes. |
| **03** | [03_PAYMENT_GATEWAY_ADAPTER_SPEC.md](docs/03_PAYMENT_GATEWAY_ADAPTER_SPEC.md) | Unified `IPaymentGatewayAdapter` interface, driver lifecycle, multi-acquirer mappings, error normalization. |
| **04** | [04_API_SPECIFICATION.md](docs/04_API_SPECIFICATION.md) | Application-agnostic REST endpoints, idempotency semantics, OpenAPI/Swagger schemas, error responses (RFC 7807). |
| **05** | [05_SECURITY_AUTHENTICATION_AND_TENANCY.md](docs/05_SECURITY_AUTHENTICATION_AND_TENANCY.md) | OAuth2/API Key authentication, multi-tenant resolution, PCI-DSS compliance scope, tokenization & encryption. |
| **06** | [06_IMPLEMENTATION_ROADMAP_AND_PROJECT_STRUCTURE.md](docs/06_IMPLEMENTATION_ROADMAP_AND_PROJECT_STRUCTURE.md) | Canonical NestJS directory structure, modular boundaries, phased implementation plan, testing strategy. |
| **07** | [07_GLOBAL_PAYMENT_ORCHESTRATION_AND_SMART_ROUTING.md](docs/07_GLOBAL_PAYMENT_ORCHESTRATION_AND_SMART_ROUTING.md) | Global multi-acquirer cascading, BIN domestic routing, circuit breakers, APMs (Pix/UPI), and Crypto rails. |
| **08** | [08_SUBSCRIPTIONS_RECURRING_AND_BILLING_ENGINE.md](docs/08_SUBSCRIPTIONS_RECURRING_AND_BILLING_ENGINE.md) | Subscription plans, recurring token billing, proration, grace periods, dunning & smart retry schedules. |
| **09** | [09_MARKETPLACES_SPLIT_PAYMENTS_AND_PAYOUTS.md](docs/09_MARKETPLACES_SPLIT_PAYMENTS_AND_PAYOUTS.md) | Multi-party split payments, platform take-rates, creator/vendor wallets, and global disbursements (ACH, SEPA, Crypto). |
| **10** | [10_DISPUTES_FRAUD_PREVENTION_AND_CHARGEBACKS.md](docs/10_DISPUTES_FRAUD_PREVENTION_AND_CHARGEBACKS.md) | Multi-tier fraud defense, dynamic 3DS2 liability shift, Ethoca/Verifi pre-chargeback alerts, and dispute representment. |
| **11** | [11_GATEWAY_INTEGRATION_AND_PAYMENT_SETUP_GUIDE.md](docs/11_GATEWAY_INTEGRATION_AND_PAYMENT_SETUP_GUIDE.md) | Step-by-step developer guide for adding new gateway adapters, merchant onboarding, credentials, SAQ-A tokenization, and testing runbook. |
| **12** | [12_PRODUCTION_ROLLOUT_AND_OPERATIONS_RUNBOOK.md](docs/12_PRODUCTION_ROLLOUT_AND_OPERATIONS_RUNBOOK.md) | Zero-downtime deployment, Kubernetes manifests, secrets provisioning, Prometheus metrics, and emergency incident procedures. |
| **13** | [13_STATE_MACHINE_IMPROVEMENTS_AND_WORKFLOW_ORCHESTRATION.md](docs/13_STATE_MACHINE_IMPROVEMENTS_AND_WORKFLOW_ORCHESTRATION.md) | Architectural roadmap for elevating the payment FSM to hierarchical statecharts (SCXML), pure deterministic transitions, and durable distributed sagas. |

---

## 3. High-Level System Context (Universal Consumers)

```mermaid
flowchart TB
    subgraph Consumers["Any Client Application"]
        CREATOR["Creator & Media Platforms<br/>(Subscribers, Pay-Per-View, Tips)"]
        SAAS["SaaS & Subscription Apps<br/>(Recurring, Usage-Based Billing)"]
        ECOM["E-Commerce & Marketplaces<br/>(Storefronts, Multi-Vendor Baskets)"]
        POS["POS / Retail Systems<br/>(Card-Present Terminals, Tap-to-Pay)"]
        MOBILE["Mobile Apps & Invoicing<br/>(In-App Checkout, QR Codes, Widgets)"]
    end

    subgraph Service["HS Payment Services (hs_payment_engine)"]
        API["REST API Surface & OpenAPI Docs<br/>(/api/v1/payments/*)"]
        AUTH["Auth & Multi-Tenant Guard<br/>(API Key / OAuth2 Bearer / Client Tokens)"]
        CORE["Payment Orchestration Core<br/>(State Machine, Redis Redlock Idempotency)"]
        ROUTER["Smart Routing & Cascading Engine<br/>(BIN Analysis, Multi-Acquirer Fallbacks, Circuit Breaker)"]
        SUB["Subscription & Billing Engine<br/>(Dunning, Proration, Invoicing)"]
        SPLIT["Split Payments & Ledger<br/>(Multi-Vendor, Commission, Wallets)"]
        ADAPTERS["Unified Gateway Adapters Layer<br/>(Stripe, Checkout, Nuvei, CCBill, Till, Adyen, Pix, Crypto)"]
        QUEUES["Async Job Worker & Dispatcher<br/>(BullMQ / Redis Reliable Outbound Callbacks)"]
    end

    subgraph Storage["Data & Cache Tier"]
        DB[(PostgreSQL / MySQL<br/>Multi-Tenant Transactions, Splits, Subscriptions)]
        CACHE[(Redis Cluster<br/>Idempotency, Distributed Locks, Circuit Breakers, Queues)]
    end

    subgraph ExternalPSPs["External Payment Rails & Acquirers"]
        ACQ_GLOBAL["Global Card Acquirers<br/>(Checkout.com, Nuvei, Stripe, Adyen)"]
        ACQ_HIGHRISK["High-Conversion / Creator Acquirers<br/>(CCBill, Segpay, Verotel, Paxum)"]
        POS_TERMINALS["Hardware Terminals<br/>(Till Cloud POS, Verifone, Pax)"]
        APM_RAILS["Local Bank Rails & APMs<br/>(Pix, UPI, iDEAL, SEPA Instant)"]
        CRYPTO_RAILS["Crypto Rails<br/>(USDT TRC20/Polygon, USDC)"]
    end

    Consumers -->|REST API + Idempotency-Key| API
    API --> AUTH
    AUTH --> CORE
    CORE <--> CACHE
    CORE <--> DB
    CORE --> ROUTER
    CORE --> SUB
    CORE --> SPLIT
    ROUTER --> ADAPTERS
    ADAPTERS --> ExternalPSPs
    ExternalPSPs -->|Inbound Webhooks| API
    CORE --> QUEUES
    QUEUES -->|Signed Event Webhooks| Consumers
```

---

## 4. Key Tenets & Non-Goals

### Tenets
1. **Application-Agnostic Core:** The engine provides flexible generic metadata (`metadata: Record<string, unknown>`) and universal transaction types suitable for any vertical (digital content, physical goods, subscriptions, donations, micro-tips).
2. **Normalized Gateway Abstraction:** The rest of the world speaks one universal payment contract; adapters isolate and absorb vendor-specific API formats.
3. **Fail-Safe & Idempotent:** Any transient network glitch, duplicate submission, or retry yields deterministic outcomes without double-charging or data loss.
4. **Immutable Audit Trail:** Every state change, authorization, capture, cascade attempt, void, and refund is immutably logged for financial reconciliation.
5. **Zero Single-Point-of-Failure:** When an acquirer drops or declines soft, the engine cascades to alternative acquirers or APMs in real time.

### Non-Goals
- **No Monolithic Front-End UI:** Presentation views belong in your client applications. This service provides headless REST endpoints and ephemeral hosted checkout tokens.
- **No Direct Cardholder Data (CHD) Storage:** Zero raw credit card PAN or CVV storage (PCI-DSS SAQ-A compliance via client-side tokenization and PSP hosted fields).

---

## 5. Production Rollout & Deployment Runbook

HS Payment Services is packaged as an Enterprise Modular Monolith ready for immediate containerized deployment across AWS, GCP, Azure, or private cloud infrastructure. For the complete operational guide, see **[12_PRODUCTION_ROLLOUT_AND_OPERATIONS_RUNBOOK.md](docs/12_PRODUCTION_ROLLOUT_AND_OPERATIONS_RUNBOOK.md)**.

### Automated Production Pre-Flight Check
Before initiating any deployment, run the automated verification script:
```bash
bash scripts/production-rollout-check.sh
```

### Quickstart A: Production Docker Compose Stack
Brings up PostgreSQL 16, Redis 7, and the compiled NestJS microservice with automatic health checks via [docker/docker-compose.yml](docker/docker-compose.yml):
```bash
docker compose -f docker/docker-compose.yml up --build -d
```

### Quickstart B: Kubernetes Deployment (EKS / GKE / AKS)
Deploys 3–20 replicas with Horizontal Pod Autoscaling (HPA), PodDisruptionBudget (PDB), Ingress with TLS 1.3, and zero-downtime rolling updates:
```bash
kubectl apply -f k8s/configmap.yaml
kubectl apply -f k8s/pdb.yaml
kubectl apply -f k8s/deployment.yaml
kubectl apply -f k8s/ingress.yaml
kubectl rollout status deployment/hs-payment-engine -n payments
```

### Quickstart C: Bare-Metal / Serverless (Cloud Run / AWS ECS)
```bash
npm install --production=false
npm run build
npm run start:prod
```

### Production Health Probes
- **Liveness:** `GET /health/live` (process uptime & PID liveness)
- **Readiness:** `GET /health/ready` (active PostgreSQL + Redis connectivity check)
- **Interactive Swagger Docs:** `GET /docs` (OpenAPI 3.0 specification)

