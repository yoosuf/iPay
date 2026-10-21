# 05 — Security, Authentication & Multi-Tenancy

## 1. Multi-Tenant Architecture & Context Resolution

The Payment Service is strictly multi-tenant. Every transaction, credential, and rule is scoped to a `Tenant` and `MerchantAccount`.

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
    HANDLER -->|Queries Scoped by tenant_id| DB
```

### Context Propagation
The service uses Node.js `AsyncLocalStorage` via a NestJS Interceptor. Once authenticated:
- Every query automatically appends `WHERE tenant_id = :tenantId`.
- Cross-tenant data leakage is structurally impossible at the repository level.

---

## 2. Authentication Strategies

| Method | Audience | Mechanism | Lifecycle |
|---|---|---|---|
| **OAuth2 Client Credentials** | Enterprise Integrators (e.g. ByondPro ERP) | `POST /api/v1/oauth2/token` with `client_id` + `client_secret` → Signed JWT | 1 hour TTL |
| **API Keys** | Server-to-Server Microservices | `X-API-Key: sk_live_...` verified against SHA-256 hashed keys in DB | Revocable, scoped permissions |
| **Signed Session Tokens** | Browser Checkout & Donation Widgets | Ephemeral HMAC-SHA256 signed token generated on backend, passed to frontend | 15 minute TTL |

---

## 3. PCI-DSS Compliance & Sensitive Data Handling

The payment service is architected to remain within **PCI-DSS SAQ A / SAQ A-EP** scope:

1. **Zero Raw Cardholder Data (CHD):**
   - The application **never** stores, logs, or transmits raw Primary Account Numbers (PAN), CVVs, or PIN blocks.
   - For web payments, cards are tokenized via PSP Hosted Fields or Checkout redirect.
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
     - Till: HMAC-SHA256 of raw body against configured merchant webhook secret.
2. **Replay Attack Mitigation:**
   - Timestamp verification ensures incoming webhooks older than 5 minutes are rejected.
3. **Idempotent Ingestion:**
   - Webhook events are deduplicated by `(gateway_code, gateway_event_id)` before triggering downstream state changes.
