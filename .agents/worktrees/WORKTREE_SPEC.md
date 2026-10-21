# Agentic Worktrees Specification: NestJS Payment Microservice

## 1. Overview & Architecture

An **Agentic Worktree** pairs a dedicated Git branch and worktree directory with an autonomous task execution tree. This allows multiple AI agents and developers to work in parallel on distinct roadmap phases without merge collisions or context contamination.

```mermaid
graph TD
    Main["main branch (Production / Golden)"]
    
    subgraph Worktrees["Active Agentic Worktrees (.worktrees/)"]
        WT1["wt-p1-foundation<br/>(feat/phase-1-foundation)"]
        WT2["wt-p2-core-processing<br/>(feat/phase-2-core-processing)"]
        WT3["wt-p3-web-webhooks<br/>(feat/phase-3-web-and-webhooks)"]
        WT4["wt-p4-tokens-refunds<br/>(feat/phase-4-tokens-and-refunds)"]
        WT5["wt-p5-hardening<br/>(feat/phase-5-hardening)"]
    end

    Main --> WT1
    WT1 -->|PR & Merge| Main
    Main --> WT2
    WT2 -->|PR & Merge| Main
    Main --> WT3
    WT3 -->|PR & Merge| Main
    Main --> WT4
    WT4 -->|PR & Merge| Main
    Main --> WT5
    WT5 -->|PR & Merge| Main
```

---

## 2. Worktree Matrix & Phase Mapping

| Phase | Worktree Directory | Git Branch | Primary Scope | Skills Activated |
|---|---|---|---|---|
| **Phase 1** | `.worktrees/p1-foundation` | `feat/phase-1-foundation` | NestJS scaffold, Docker Compose, DB migrations, `IPaymentGatewayAdapter`, `MockGatewayAdapter` | `payment-gateway-adapter`, `payment-multitenancy-security` |
| **Phase 2** | `.worktrees/p2-core-processing` | `feat/phase-2-core-processing` | `ApiKeyGuard`, `TenantContext`, `POST /terminals/sale`, `TillGatewayAdapter`, Redis Redlock | `payment-idempotency-and-state`, `payment-gateway-adapter` |
| **Phase 3** | `.worktrees/p3-web-webhooks` | `feat/phase-3-web-and-webhooks` | Hosted checkout sessions, Raw-body HMAC webhook validation, BullMQ outbound callbacks | `payment-webhook-pipeline`, `payment-gateway-adapter` |
| **Phase 4** | `.worktrees/p4-tokens-refunds` | `feat/phase-4-tokens-and-refunds` | Tokenization, saved payment methods, full/partial refunds, over-refund guard | `payment-idempotency-and-state`, `payment-e2e-testing` |
| **Phase 5** | `.worktrees/p5-hardening` | `feat/phase-5-hardening` | Swagger OpenAPI, Pino log redaction, Health checks, Prometheus metrics, Load & Chaos tests | `payment-e2e-testing`, `payment-multitenancy-security` |

---

## 3. Worktree Protocol & Quality Gates

Every worktree has a strict **Definition of Done (DoD)** before it can be merged into `main`:

1. **Compilation Gate:** `tsc --noEmit` exits with status `0`.
2. **Linting Gate:** `npm run lint` reports zero errors.
3. **Unit Test Gate:** `npm run test` passes with >= 90% coverage on new domain logic.
4. **Integration Gate:** `npm run test:e2e` passes against local Docker Postgres and Redis.
5. **No Regressions:** Downstream worktree dependencies remain unbroken.

---

## 4. Setup Command

To initialize all worktrees automatically:
```bash
bash scripts/setup-agentic-worktrees.sh
```
