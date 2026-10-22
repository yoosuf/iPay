# 05 — Security, Authentication & Multi-Tenancy

## 1. Multi-Tenant Architecture & Context Resolution

The Universal Payment Service is strictly multi-tenant. Every transaction, credential, routing rule, and customer payment method is isolated and scoped to a `Tenant` and `MerchantAccount`.

```mermaid
flowchart TD
    REQ["Incoming Inbound Request<br/>(Header: Authorization or X-API-Key)"]
    GUARD["NestJS AuthGuard & TenancyInterceptor"]
    DB[(Tenant & Key Store)]
    CTX["AsyncLocalStorage<br/>(RequestScoped SecurityContext)"]
    HANDLER["Payment Controller & Application Service"]

    REQ --> GUARD
    GUARD --> DB
    GUARD -->|Hydrates Tenant Context| CTX
    CTX --> HANDLER
    HANDLER -->|Queries Strictly Scoped by tenant_id| DB
```

### Context Propagation
The service uses Node.js `AsyncLocalStorage` via a NestJS Interceptor. Once authenticated:
- Every database query automatically appends `WHERE tenant_id = :tenantId`.
- Cross-tenant data leakage is structurally impossible at the repository and ORM level.
- Multi-merchant accounts within the same tenant are partitioned by `merchant_account_id`.

---

## 2. Universal Authentication Strategies

| Method | Target Audience | Mechanism | Lifecycle | Status |
|---|---|---|---|:---:|
| **API Keys (`X-API-Key`)** | Server-to-Server Integrations & Inbound Merchant Requests | `X-API-Key: sk_live_...` verified against hashed tenant records, sets `AsyncLocalStorage` tenant scope | Revocable, scoped permissions | ✅ Active |
| **Bearer Tokens (`Authorization`)** | Consuming microservices & ERP backends | `Authorization: Bearer <token>` scoped to tenant context | Configurable TTL | ✅ Supported |
| **Signed Ephemeral Session Tokens** | Client Frontend Checkouts, Mobile SDKs & Hosted Pages | Ephemeral session ID created via `POST /api/v1/checkout/sessions` passed to checkout frames | 30 minute TTL | ✅ Active |

---

## 3. PCI-DSS Compliance & Sensitive Data Handling

The payment service is architected to remain within **PCI-DSS SAQ A / SAQ A-EP** scope:

1. **Zero Raw Cardholder Data (CHD):**
   - The application **never** stores, logs, or transmits raw Primary Account Numbers (PAN), CVVs, or PIN blocks.
   - For web and mobile payments, cards are tokenized via PSP Hosted Fields, Apple Pay/Google Pay, or Checkout redirects.
   - For terminal payments, physical POS terminals encrypt PIN/card data at hardware level (P2PE) and communicate directly with the PSP processor.
2. **Masked Card Storage:**
   - Only masked metadata is persisted: `card_brand` (e.g., Visa), `last4` (e.g., 4242), `exp_month`, `exp_year`.
3. **Gateway Credentials Encryption at Rest:**
   - Merchant gateway API keys and secrets stored in `GATEWAY_CONFIG` are encrypted using **AES-256-GCM** with unique initialization vectors (IV) and AWS KMS / HashiCorp Vault managed keys.
4. **Log Redaction Middleware:**
   - A Pino log serializer inspects and sanitizes all payloads before stdout.
   - Keys matching `password`, `secret`, `apiKey`, `pan`, `cvv`, `cardNumber` are masked as `[REDACTED]`.

---

## 4. Webhook Ingestion Security

External gateway webhooks arrive over the public internet and must be verified before processing:

1. **Cryptographic Signature Verification:**
   - Each PSP adapter implements `verifyWebhook()`.
   - Examples:
     - Stripe: `stripe-signature` timestamped HMAC.
     - Till / Nuvei / CCBill: HMAC-SHA256 of raw body against configured merchant webhook secret.
2. **Replay Attack Mitigation:**
   - Timestamp verification ensures incoming webhooks older than 5 minutes are rejected.
3. **Idempotent Ingestion:**
   - Webhook events are deduplicated by `(gateway_code, gateway_event_id)` before triggering downstream state changes.

---

## 5. Domain-Driven Design (DDD) & Security Invariants

### A. Tenancy Domain Model (DIP)
- **`MerchantAccountAggregate`**: Enforces canonical business types (`ECOM`, `SAAS`, `CREATOR`, `RETAIL_POS`, `MARKETPLACE`, `GLOBAL`) and activation lifecycles.
- **`TENANCY_REPOSITORY` Port**: Isolates tenant validation from direct database queries, allowing in-memory mocking for isolated unit tests.

### B. PCI-DSS SAQ-A Compliant Tokenization
- **`StoredPaymentMethodAggregate`**: Encapsulates saved card tokens with strict invariants:
  - Zero raw PAN storage: only `CardSummaryVO` masked representation (`**** **** **** 4242`).
  - Strict customer-level default method synchronization (`clearDefaultsForCustomer`).
  - Cryptographic revocation (`revoke`) preventing reused revoked tokens.
  - Event dispatch: `PaymentMethodTokenizedDomainEvent`.

### C. Database-Level AES-256-GCM Credential Vault
- **`EncryptionService`**: Authenticated encryption with 12-byte initialization vectors (IV) and 16-byte authentication tags.
- **`GatewayConfigService`**: Decrypts acquirer credentials on-demand with a 60-second in-memory TTL cache to eliminate database load and database-level secret leaks.

