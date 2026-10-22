# HS Payment Services — Universal Architecture & Solution Suite (Docs Index)

Welcome to the comprehensive specification, architecture, and developer suite for **HS Payment Services** (`hs_payment_engine`), a high-performance, resilient, and application-agnostic **Universal Payment Orchestration & Smart Routing Microservice** built with [NestJS](https://nestjs.com/) and TypeScript.

---

## 13-Document Specification Suite

| # | Document | Purpose & Key Topics | Status |
|---|---|---|:---:|
| **01** | [01_ARCHITECTURE_OVERVIEW.md](01_ARCHITECTURE_OVERVIEW.md) | Enterprise Modular Monolith pattern, C4 container & component diagrams, Hexagonal (Ports & Adapters) design, bounded contexts matrix, tech stack. | ✅ Production Ready |
| **02** | [02_DOMAIN_MODEL_AND_DATABASE_SCHEMA.md](02_DOMAIN_MODEL_AND_DATABASE_SCHEMA.md) | Universal domain entities, 9-state transaction state machines, ER diagrams, PostgreSQL 16 DDL, and indexes. | ✅ Production Ready |
| **03** | [03_PAYMENT_GATEWAY_ADAPTER_SPEC.md](03_PAYMENT_GATEWAY_ADAPTER_SPEC.md) | Unified `IPaymentGatewayAdapter` port, driver lifecycle, multi-acquirer mappings, error normalization, and webhook HMAC verification strategies. | ✅ Production Ready |
| **04** | [04_API_SPECIFICATION.md](04_API_SPECIFICATION.md) | Complete application-agnostic REST endpoints inventory (charges, sessions, tokens, terminals, wallets, refunds, voids, webhooks, ledger, disputes, configs), idempotency semantics, and RFC 7807 problem details. | ✅ Production Ready |
| **05** | [05_SECURITY_AUTHENTICATION_AND_TENANCY.md](05_SECURITY_AUTHENTICATION_AND_TENANCY.md) | API Key authentication, request-scoped `AsyncLocalStorage` tenant context, PCI-DSS SAQ-A compliance, AES-256-GCM credential vault with 60s TTL cache. | ✅ Production Ready |
| **06** | [06_IMPLEMENTATION_ROADMAP_AND_PROJECT_STRUCTURE.md](06_IMPLEMENTATION_ROADMAP_AND_PROJECT_STRUCTURE.md) | Canonical NestJS directory structure, modular boundaries, 5 completed roadmap phases, and test metrics (158 passing tests across 37 test suites). | ✅ Production Ready |
| **07** | [07_GLOBAL_PAYMENT_ORCHESTRATION_AND_SMART_ROUTING.md](07_GLOBAL_PAYMENT_ORCHESTRATION_AND_SMART_ROUTING.md) | Global multi-acquirer cascading, BIN domestic routing, circuit breakers, Apple Pay / Google Pay dynamic cryptograms, APMs (Pix), and Crypto rails. | ✅ Production Ready |
| **08** | [08_SUBSCRIPTIONS_RECURRING_AND_BILLING_ENGINE.md](08_SUBSCRIPTIONS_RECURRING_AND_BILLING_ENGINE.md) | Recurring billing lifecycle FSM, plan creation, automated token renewals, proration, and `ExponentialBackoffDunningStrategy` retries. | ✅ Production Ready |
| **09** | [09_MARKETPLACES_SPLIT_PAYMENTS_AND_PAYOUTS.md](09_MARKETPLACES_SPLIT_PAYMENTS_AND_PAYOUTS.md) | Multi-party split payments, platform take-rates, balanced double-entry accounting invariant ($\sum \text{Debits} = \sum \text{Credits}$), and multi-rail payouts. | ✅ Production Ready |
| **10** | [10_DISPUTES_FRAUD_PREVENTION_AND_CHARGEBACKS.md](10_DISPUTES_FRAUD_PREVENTION_AND_CHARGEBACKS.md) | Multi-tier fraud defense, dynamic 3DS2 liability shift, Ethoca/Verifi pre-chargeback alerts deflection, and automated evidence submission. | ✅ Production Ready |
| **11** | [11_GATEWAY_INTEGRATION_AND_PAYMENT_SETUP_GUIDE.md](11_GATEWAY_INTEGRATION_AND_PAYMENT_SETUP_GUIDE.md) | Step-by-step developer guide for adding new gateway adapters, merchant onboarding, database-level AES-256-GCM credentials, SAQ-A tokenization, and end-to-end testing runbook. | ✅ Production Ready |
| **12** | [12_PRODUCTION_ROLLOUT_AND_OPERATIONS_RUNBOOK.md](12_PRODUCTION_ROLLOUT_AND_OPERATIONS_RUNBOOK.md) | Zero-downtime deployment, Kubernetes manifests, secrets provisioning, Prometheus golden signals (`GET /metrics`), and emergency incident procedures. | ✅ Production Ready |
| **13** | [13_STATE_MACHINE_IMPROVEMENTS_AND_WORKFLOW_ORCHESTRATION.md](13_STATE_MACHINE_IMPROVEMENTS_AND_WORKFLOW_ORCHESTRATION.md) | Architectural roadmap for elevating the payment FSM to hierarchical statecharts (SCXML), pure deterministic transitions, and durable distributed sagas. | ✅ Production Ready |

---

## Codebase Status & Verification

- **Architecture:** Enterprise Modular Monolith adhering to Hexagonal Architecture (Ports & Adapters) and Domain-Driven Design (DDD).
- **Test Metrics:** 37 test suites passed, 158 unit & integration tests passing (100% pass rate).
- **API Surface:** Interactive OpenAPI / Swagger documentation live at `/docs`.
- **Observability:** Prometheus telemetry exposition live at `/metrics`, Kubernetes probes at `/health/live` and `/health/ready`.
- **For project overview, quickstart, and deployment instructions, see the [Root README](../README.md).**

