# Payment Microservice Architecture & Development Rules

These rules apply to all agent interactions and code generation within this repository.

## 1. Architectural Integrity (Hexagonal / Ports & Adapters)
- **Domain Core Purity:** Files under `src/modules/payments/domain/` MUST NOT import anything from external frameworks (NestJS controllers, TypeORM entities, Axios, Stripe SDK, etc.). They must contain pure TypeScript entities, value objects, and state machines.
- **Pluggable Adapters:** Gateway implementations must strictly implement `IPaymentGatewayAdapter`. No controller or use-case may directly invoke gateway SDKs or HTTP endpoints without going through this interface.
- **Factory Resolution:** Adapters must be resolved via `PaymentGatewayFactory` based on tenant routing rules or explicit merchant configuration.

## 2. Security & PCI-DSS SAQ-A Compliance
- **Zero Cardholder Data (CHD) Storage:** NEVER write code that persists or logs raw Primary Account Numbers (PAN), CVVs, or PINs. Only store masked cards (`last4`, `brand`, `expMonth`, `expYear`) and PSP gateway tokens.
- **Credential Encryption:** All merchant gateway credentials in `GATEWAY_CONFIG` must be encrypted at rest using AES-256-GCM with unique initialization vectors (IV).
- **Log Redaction:** All Pino loggers must redact sensitive keys (`apiKey`, `clientSecret`, `password`, `cardNumber`, `cvv`, `authorization`).

## 3. Distributed Idempotency & Concurrency
- **Mandatory Idempotency:** All state-changing payment and refund endpoints (`POST /api/v1/payments/*`) must require and enforce the `Idempotency-Key` header.
- **Redlock Concurrency:** Concurrent requests with the same idempotency key or against the same active terminal/transaction must acquire a distributed Redis lock. Never process a charge without acquiring the lock first.
- **Deterministic Replay:** If an identical request with an already-completed idempotency key arrives, return the cached result with `X-Cache-Lookup: HIT` without re-executing against the payment gateway.

## 4. Multi-Tenancy & Data Scoping
- **Strict Tenant Isolation:** Every transactional query must be scoped by `tenant_id` and `merchant_account_id`.
- **Context Hydration:** Use NestJS guards/interceptors with Node.js `AsyncLocalStorage` to ensure the active tenant context is automatically available across the call stack.

## 5. Error Handling & Standards
- **RFC 7807 Problem Details:** All API errors must follow RFC 7807 (`type`, `title`, `status`, `detail`, `instance`, `code`, `correlationId`).
- **Normalized Error Codes:** Gateway raw error codes must be mapped to the standardized `NormalizedErrorCode` enum (e.g., `CARD_DECLINED`, `INSUFFICIENT_FUNDS`, `EXPIRED_CARD`, `GATEWAY_TIMEOUT`).
