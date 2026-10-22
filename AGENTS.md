# HS Payment Services (`hs_payment_engine`) — Agent Guidelines

Welcome to **HS Payment Services** (`hs_payment_engine`), the universal, high-conversion payment orchestration microservice. This repository is architected for autonomous multi-agent engineering.

## 1. Complete 13-Document Specification Suite
All technical specifications and system designs are located in `docs/`:
- `01_ARCHITECTURE_OVERVIEW.md`: Universal Hexagonal architecture, ports & adapters, component topology.
- `02_DOMAIN_MODEL_AND_DATABASE_SCHEMA.md`: Universal ER models, transaction state machines, PostgreSQL 16 DDL.
- `03_PAYMENT_GATEWAY_ADAPTER_SPEC.md`: `IPaymentGatewayAdapter` interface, driver lifecycle, global acquirers, error normalization.
- `04_API_SPECIFICATION.md`: Application-agnostic REST endpoints, idempotency headers, OpenAPI schemas.
- `05_SECURITY_AUTHENTICATION_AND_TENANCY.md`: OAuth2/API Key guards, PCI-DSS SAQ-A compliance, AES-256-GCM.
- `06_IMPLEMENTATION_ROADMAP_AND_PROJECT_STRUCTURE.md`: 5-phase execution plan and canonical NestJS modular layout.
- `07_GLOBAL_PAYMENT_ORCHESTRATION_AND_SMART_ROUTING.md`: Multi-acquirer cascading, BIN domestic routing, circuit breakers, APM/Crypto rails.
- `08_SUBSCRIPTIONS_RECURRING_AND_BILLING_ENGINE.md`: Recurring billing, proration, grace periods, smart dunning schedules.
- `09_MARKETPLACES_SPLIT_PAYMENTS_AND_PAYOUTS.md`: Multi-vendor splits, platform commission, creator/merchant wallets, and global payout rails.
- `10_DISPUTES_FRAUD_PREVENTION_AND_CHARGEBACKS.md`: Dynamic 3DS2 liability shift, Ethoca/Verifi pre-chargeback alerts, and dispute representment.
- `11_GATEWAY_INTEGRATION_AND_PAYMENT_SETUP_GUIDE.md`: Developer guide for adding new gateway adapters, merchant onboarding, credentials, SAQ-A tokenization, and testing runbook.
- `12_PRODUCTION_ROLLOUT_AND_OPERATIONS_RUNBOOK.md`: Zero-downtime deployment, Kubernetes manifests, secrets provisioning, Prometheus metrics, and emergency incident procedures.
- `13_STATE_MACHINE_IMPROVEMENTS_AND_WORKFLOW_ORCHESTRATION.md`: Pure function statecharts (SCXML), hierarchical sub-states, and durable distributed workflow sagas.

## 2. Dedicated Agentic Skills
Specialized skills are available in `.agents/skills/`:
- `payment-gateway-adapter`: Building and testing PSP adapters (Till, Payrix, Stripe, Mock).
- `payment-idempotency-and-state`: Implementing distributed idempotency locks, Redis Redlock, and state transitions.
- `payment-smart-routing-and-cascade`: Multi-acquirer cascading fallbacks, BIN routing rules, circuit breakers, and APMs.
- `payment-webhook-pipeline`: Implementing inbound raw body HMAC signature validation and BullMQ event dispatch.
- `payment-multitenancy-security`: Enforcing AsyncLocalStorage tenant scoping, AES-256-GCM credential encryption, and API keys.
- `payment-e2e-testing`: Setting up Testcontainers (Postgres + Redis), mock gateway scenarios, and concurrency tests.

## 3. Agentic Worktrees & Execution Trees
Implementation tasks are organized into isolated agentic worktrees in `.agents/worktrees/`:
- `PHASE_1_FOUNDATION.md`: NestJS scaffold, Docker Compose, DB migrations, Hexagonal gateway port & Mock adapter.
- `PHASE_2_CORE_PROCESSING.md`: Multi-tenancy guard, Smart Routing & Cascading, Redis idempotency interceptor, Terminal & Charge endpoints.
- `PHASE_3_WEB_AND_WEBHOOKS.md`: Hosted checkout sessions, raw HMAC webhook pipeline, BullMQ background queues.
- `PHASE_4_TOKENS_AND_REFUNDS.md`: Card tokenization, stored payment methods, full/partial refunds, over-refund guard, APM/Crypto rails.
- `PHASE_5_HARDENING.md`: Swagger/OpenAPI docs, stress testing, health probes, Prometheus metrics.

Run `bash scripts/setup-agentic-worktrees.sh` to initialize isolated git worktree directories for parallel agentic development.
