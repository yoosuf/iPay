# HS Payment Services — Universal Architecture & Solution Suite (Docs Index)

Welcome to the specification and architecture suite for **HS Payment Services** (`hs_payment_engine`).

## 12-Document Specification Suite

| # | Document | Purpose & Key Topics |
|---|---|---|
| **01** | [01_ARCHITECTURE_OVERVIEW.md](01_ARCHITECTURE_OVERVIEW.md) | Enterprise Modular Monolith pattern, C4 container & component diagrams, Hexagonal (Ports & Adapters) design, tech stack. |
| **02** | [02_DOMAIN_MODEL_AND_DATABASE_SCHEMA.md](02_DOMAIN_MODEL_AND_DATABASE_SCHEMA.md) | Universal domain entities, transaction state machines, ER diagrams, PostgreSQL 16 DDL, and indexes. |
| **03** | [03_PAYMENT_GATEWAY_ADAPTER_SPEC.md](03_PAYMENT_GATEWAY_ADAPTER_SPEC.md) | Unified `IPaymentGatewayAdapter` interface, driver lifecycle, multi-acquirer mappings, error normalization. |
| **04** | [04_API_SPECIFICATION.md](04_API_SPECIFICATION.md) | Application-agnostic REST endpoints, idempotency semantics, OpenAPI/Swagger schemas, error responses (RFC 7807). |
| **05** | [05_SECURITY_AUTHENTICATION_AND_TENANCY.md](05_SECURITY_AUTHENTICATION_AND_TENANCY.md) | OAuth2/API Key authentication, multi-tenant resolution, PCI-DSS compliance scope, tokenization & encryption. |
| **06** | [06_IMPLEMENTATION_ROADMAP_AND_PROJECT_STRUCTURE.md](06_IMPLEMENTATION_ROADMAP_AND_PROJECT_STRUCTURE.md) | Canonical NestJS directory structure, modular boundaries, phased implementation plan, testing strategy. |
| **07** | [07_GLOBAL_PAYMENT_ORCHESTRATION_AND_SMART_ROUTING.md](07_GLOBAL_PAYMENT_ORCHESTRATION_AND_SMART_ROUTING.md) | Global multi-acquirer cascading, BIN domestic routing, circuit breakers, APMs (Pix/UPI), and Crypto rails. |
| **08** | [08_SUBSCRIPTIONS_RECURRING_AND_BILLING_ENGINE.md](08_SUBSCRIPTIONS_RECURRING_AND_BILLING_ENGINE.md) | Subscription plans, recurring token billing, proration, grace periods, dunning & smart retry schedules. |
| **09** | [09_MARKETPLACES_SPLIT_PAYMENTS_AND_PAYOUTS.md](09_MARKETPLACES_SPLIT_PAYMENTS_AND_PAYOUTS.md) | Multi-party split payments, platform take-rates, creator/vendor wallets, and global disbursements (ACH, SEPA, Crypto). |
| **10** | [10_DISPUTES_FRAUD_PREVENTION_AND_CHARGEBACKS.md](10_DISPUTES_FRAUD_PREVENTION_AND_CHARGEBACKS.md) | Multi-tier fraud defense, dynamic 3DS2 liability shift, Ethoca/Verifi pre-chargeback alerts, and dispute representment. |
| **11** | [11_GATEWAY_INTEGRATION_AND_PAYMENT_SETUP_GUIDE.md](11_GATEWAY_INTEGRATION_AND_PAYMENT_SETUP_GUIDE.md) | Step-by-step developer guide for adding new gateway adapters, merchant onboarding, credentials, SAQ-A tokenization, and testing runbook. |
| **12** | [12_PRODUCTION_ROLLOUT_AND_OPERATIONS_RUNBOOK.md](12_PRODUCTION_ROLLOUT_AND_OPERATIONS_RUNBOOK.md) | Zero-downtime deployment, Kubernetes manifests, secrets provisioning, Prometheus metrics, and emergency incident procedures. |

---

For the main project documentation, architecture overview, and deployment runbook, please see the [Root README](../README.md).
