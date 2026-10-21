# Agentic Worktree: Phase 1 — Foundation & Hexagonal Setup

- **Target Branch:** `feat/phase-1-foundation`
- **Worktree Directory:** `.worktrees/p1-foundation`
- **Related Skill:** `payment-gateway-adapter`, `payment-multitenancy-security`
- **Prerequisites:** None

---

## 1. Objectives & Deliverables
Establish the foundational NestJS 10.x TypeScript microservice, containerization, database ORM entities/migrations, and the hexagonal payment gateway port with an offline `MockGatewayAdapter`.

---

## 2. Step-by-Step Task Tree

```mermaid
graph TD
    T1["Task 1.1: Scaffold NestJS Project (TypeScript Strict)"] --> T2["Task 1.2: Docker Compose (Postgres 16 + Redis 7)"]
    T2 --> T3["Task 1.3: Database Entities & Initial Migration"]
    T3 --> T4["Task 1.4: Hexagonal IPaymentGatewayAdapter & DTOs"]
    T4 --> T5["Task 1.5: MockGatewayAdapter & Factory Pattern"]
    T5 --> T6["Task 1.6: Base Health Endpoint & Unit Tests"]
```

### Detailed Tasks:
1. **Task 1.1: Project Scaffolding & Configuration**
   - Initialize NestJS with `@nestjs/config`, `class-validator`, `class-transformer`.
   - Setup `tsconfig.json` with strict mode (`strict: true`, `noImplicitAny: true`).
   - Configure Pino structured logging with correlation IDs.

2. **Task 1.2: Docker & Infrastructure**
   - Create `docker/docker-compose.yml` defining:
     - PostgreSQL 16 on port `5432` with healthcheck.
     - Redis 7 on port `6379` with password and persistence.
   - Create multi-stage `Dockerfile` (build, test, production).

3. **Task 1.3: Domain Entities & ORM Setup**
   - Define database schema in `src/database/entities/`:
     - `Tenant`, `Merchant`, `MerchantAccount`, `GatewayConfig`.
     - `PaymentTransaction`, `RefundTransaction`, `StoredPaymentMethod`, `DeviceTerminal`.
   - Setup TypeORM data-source and generate initial migration (`001_initial_schema.ts`).

4. **Task 1.4: Payment Gateway Port**
   - Create `src/modules/gateways/interfaces/payment-gateway-adapter.interface.ts`.
   - Define DTOs: `GatewaySaleRequest`, `GatewayPaymentResult`, `NormalizedErrorCode`.

5. **Task 1.5: Mock Adapter & Factory**
   - Implement `MockGatewayAdapter` fulfilling `IPaymentGatewayAdapter`.
   - Implement `PaymentGatewayFactory` for dependency injection.

---

## 3. Definition of Done (DoD) & Verification
- [ ] `docker compose -f docker/docker-compose.yml up -d` boots Postgres and Redis cleanly.
- [ ] `npm run typeorm migration:run` successfully executes against Postgres.
- [ ] `npm run test` executes unit tests verifying `MockGatewayAdapter` and `PaymentGatewayFactory`.
- [ ] `GET /health` returns `{"status": "ok", "db": true, "redis": true}`.
