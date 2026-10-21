# Agentic Worktree: Phase 5 — Production Hardening & Observability

- **Target Branch:** `feat/phase-5-hardening`
- **Worktree Directory:** `.worktrees/p5-hardening`
- **Related Skill:** `payment-e2e-testing`, `payment-multitenancy-security`
- **Prerequisites:** Phase 4 complete (`feat/phase-4-tokens-and-refunds` merged into base)

---

## 1. Objectives & Deliverables
Prepare the payment microservice for enterprise production deployment: 100% OpenAPI/Swagger coverage, RFC 7807 problem details error filter, Pino sensitive log redaction, Kubernetes health probes, Prometheus metrics, and automated concurrency stress tests.

---

## 2. Step-by-Step Task Tree

```mermaid
graph TD
    T1["Task 5.1: Swagger / OpenAPI 3.0 Documentation"] --> T2["Task 5.2: Global RFC 7807 Exception Filter"]
    T2 --> T3["Task 5.3: Pino Sensitive Data Redaction"]
    T3 --> T4["Task 5.4: Health Checks & Prometheus Metrics"]
    T4 --> T5["Task 5.5: Autocannon / K6 Concurrency Stress Tests"]
    T5 --> T6["Task 5.6: CI/CD Pipeline (GitHub Actions / Bitbucket)"]
```

### Detailed Tasks:
1. **Task 5.1: OpenAPI / Swagger Specification**
   - Configure `@nestjs/swagger` with Bearer auth, API key header, and response schemas.
   - Serve Swagger UI at `/docs` (and export raw `swagger.json` for client SDK generation).

2. **Task 5.2: RFC 7807 Problem Details Filter**
   - Implement `HttpExceptionFilter` adhering to RFC 7807.
   - Return normalized responses with `type`, `title`, `status`, `detail`, `instance`, `code`, and `correlationId`.

3. **Task 5.3: Sensitive Log Redaction**
   - Audit all Pino log outputs.
   - Ensure keys matching `cardNumber`, `pan`, `cvv`, `apiKey`, `password`, `secret` are redacted as `[REDACTED]`.

4. **Task 5.4: Observability & Health Checks**
   - Implement `@nestjs/terminus` health probes:
     - `/health/live`: Liveness check (process up).
     - `/health/ready`: Readiness check (Postgres connection pool, Redis ping).
   - Expose Prometheus metrics at `/metrics` (transaction counts, latency histograms, error rates).

5. **Task 5.5: Stress & Chaos Testing**
   - Run concurrency tests (100 parallel requests) to verify that Redlock prevents all duplicate charges and race conditions.

6. **Task 5.6: CI/CD Pipeline**
   - Create `.github/workflows/ci.yml`:
     - Linting (`npm run lint`).
     - TypeScript compile (`tsc --noEmit`).
     - Unit tests (`npm run test`).
     - Testcontainers E2E test run (`npm run test:e2e`).
     - Docker image build & scan.

---

## 3. Definition of Done (DoD) & Verification
- [ ] Swagger UI at `/docs` loads without errors and includes all payment endpoints.
- [ ] Error responses strictly conform to RFC 7807 format.
- [ ] `/health/ready` returns 200 when Postgres and Redis are reachable.
- [ ] Prometheus `/metrics` endpoint exports transaction metrics.
- [ ] Concurrency stress test runs with zero double charges or data corruption.
- [ ] CI pipeline runs cleanly green on pull requests.
