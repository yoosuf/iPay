# 02 — Domain Model & Database Schema

## 1. Universal Domain Entities & Relationships

The payment engine model separates organizational multi-tenancy (`Tenant`, `Merchant`, `MerchantAccount`, `GatewayConfig`) from universal transactional aggregates (`PaymentTransaction`, `RefundTransaction`, `StoredPaymentMethod`, `RoutingRule`, `CascadeAttempt`).

```mermaid
erDiagram
    TENANT ||--o{ MERCHANT : owns
    MERCHANT ||--o{ MERCHANT_ACCOUNT : configures
    MERCHANT_ACCOUNT ||--o{ GATEWAY_CONFIG : binds
    MERCHANT_ACCOUNT ||--o{ ROUTING_RULE : enforces
    ROUTING_RULE ||--o{ ROUTING_TARGET : priorities
    ROUTING_TARGET ||--|| GATEWAY_CONFIG : targets
    MERCHANT_ACCOUNT ||--o{ PAYMENT_TRANSACTION : executes
    PAYMENT_TRANSACTION ||--o{ CASCADE_ATTEMPT : tracks
    PAYMENT_TRANSACTION ||--o{ REFUND_TRANSACTION : has
    PAYMENT_TRANSACTION ||--o| STORED_PAYMENT_METHOD : creates_or_uses
    MERCHANT_ACCOUNT ||--o{ DEVICE_TERMINAL : pairs
    PAYMENT_TRANSACTION ||--o{ TRANSACTION_AUDIT_LOG : tracks
    PAYMENT_TRANSACTION ||--o{ OUTBOUND_CALLBACK : triggers

    TENANT {
        uuid id PK
        string code UK
        string name
        boolean is_active
        timestamp created_at
    }

    MERCHANT {
        uuid id PK
        uuid tenant_id FK
        string code UK
        string name
        string country_code
        string currency
        timestamp created_at
    }

    MERCHANT_ACCOUNT {
        uuid id PK
        uuid merchant_id FK
        string code UK
        string business_type "ECOM, SAAS, CREATOR, RETAIL_POS, MARKETPLACE"
        string default_gateway_code
        boolean is_active
    }

    GATEWAY_CONFIG {
        uuid id PK
        uuid merchant_account_id FK
        string gateway_code "STRIPE, CHECKOUT, NUVEI, CCBILL, SEGPAY, TILL, PIX, CRYPTO"
        jsonb encrypted_credentials "AES-256-GCM ciphertext + IV"
        string environment "SANDBOX, PRODUCTION"
        boolean is_enabled
    }

    ROUTING_RULE {
        uuid id PK
        uuid merchant_account_id FK
        string rule_name
        int priority "1 (Highest) to 100"
        jsonb conditions "currency, issuer_country, bin_range, amount_min, amount_max, risk_tier"
        boolean is_active
    }

    ROUTING_TARGET {
        uuid id PK
        uuid routing_rule_id FK
        uuid gateway_config_id FK
        int priority_order "1=Primary, 2=Secondary, 3=Tertiary"
        decimal volume_percentage "e.g. 70.00"
        boolean enable_cascade
    }

    PAYMENT_TRANSACTION {
        uuid id PK
        uuid tenant_id FK
        uuid merchant_account_id FK
        string transaction_reference UK
        string idempotency_key
        decimal amount
        string currency "ISO 4217 or CRYPTO"
        string channel "CARD_PRESENT, WEB_PAY, TOKEN_PAY, QR, APM_INSTANT, CRYPTO"
        string gateway_code
        string gateway_transaction_id
        string status "INITIATED, PENDING, AUTHORIZED, CAPTURED, FAILED, VOIDED, PARTIALLY_REFUNDED, REFUNDED"
        string customer_reference
        string customer_email
        string error_code
        string error_message
        jsonb metadata "Universal custom attributes for any application"
        timestamp created_at
        timestamp updated_at
    }

    CASCADE_ATTEMPT {
        uuid id PK
        uuid payment_transaction_id FK
        int attempt_number
        string gateway_code
        string status "SUCCESS, DECLINED, ERROR"
        string raw_response_code
        string normalized_error_code
        int latency_ms
        timestamp attempted_at
    }

    REFUND_TRANSACTION {
        uuid id PK
        uuid payment_transaction_id FK
        string refund_reference UK
        string idempotency_key
        decimal amount
        string currency
        string gateway_refund_id
        string status "PENDING, SUCCESS, FAILED"
        string reason
        timestamp created_at
    }

    STORED_PAYMENT_METHOD {
        uuid id PK
        uuid merchant_account_id FK
        string customer_reference
        string gateway_token
        string card_brand
        string masked_pan "e.g. **** **** **** 4242"
        string exp_month
        string exp_year
        boolean is_default
        timestamp created_at
    }

    DEVICE_TERMINAL {
        uuid id PK
        uuid merchant_account_id FK
        string device_serial_number UK
        string terminal_model
        string pairing_code
        string status "PAIRED, UNPAIRED, OFFLINE"
        timestamp last_heartbeat
    }
```

---

## 2. Universal Transaction Finite State Machine (FSM)

```mermaid
stateDiagram-v2
    [*] --> INITIATED: Request Received
    INITIATED --> PENDING: Lock Acquired & Gateway Request Dispatched
    PENDING --> AUTHORIZED: 2-Step Auth Successful (Funds Reserved)
    PENDING --> CAPTURED: 1-Step Sale Successful (Synchronous or Webhook)
    PENDING --> FAILED: Hard Decline / All Cascades Exhausted
    INITIATED --> FAILED: Validation / Lock Contention / Gateway Unavailable

    AUTHORIZED --> CAPTURED: Capture Request Received
    AUTHORIZED --> VOIDED: Void / Cancel Authorization

    CAPTURED --> PARTIALLY_REFUNDED: Partial Refund Executed
    PARTIALLY_REFUNDED --> PARTIALLY_REFUNDED: Subsequent Partial Refund
    PARTIALLY_REFUNDED --> REFUNDED: Total Amount Refunded
    CAPTURED --> REFUNDED: Full Refund Executed

    FAILED --> [*]
    VOIDED --> [*]
    REFUNDED --> [*]
```

### State Definitions
- **`INITIATED`**: Payment intent validated and stored locally, prior to external network call.
- **`PENDING`**: Request in-flight to external payment gateway (or waiting for customer completion on hosted web/QR/blockchain).
- **`AUTHORIZED`**: Funds reserved on cardholder account (pre-auth). Requires capture step.
- **`CAPTURED`**: Settlement confirmed. Transaction is successful and irreversible except via refund.
- **`FAILED`**: Explicit terminal decline, network timeout exceeding retry limits, or un-cascadable error.
- **`VOIDED`**: Prior authorization cancelled before settlement.
- **`PARTIALLY_REFUNDED`**: Portion of original captured amount refunded ($refunded < $captured).
- **`REFUNDED`**: Full original captured amount refunded ($refunded == $captured).

---

## 3. Database Tables & DDL Specification (PostgreSQL 16)

```sql
-- Enums
CREATE TYPE payment_channel_enum AS ENUM (
    'CARD_PRESENT', 'WEB_PAY', 'TOKEN_PAY', 'QR', 'APM_INSTANT', 'CRYPTO'
);

CREATE TYPE transaction_status_enum AS ENUM (
    'INITIATED', 'PENDING', 'AUTHORIZED', 'CAPTURED', 
    'FAILED', 'VOIDED', 'PARTIALLY_REFUNDED', 'REFUNDED'
);

-- Core Payment Transactions Table
CREATE TABLE payment_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    merchant_account_id UUID NOT NULL,
    transaction_reference VARCHAR(64) NOT NULL UNIQUE,
    idempotency_key VARCHAR(128),
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    currency VARCHAR(8) NOT NULL, -- Supports ISO 4217 (USD, EUR) and Crypto (USDT, USDC)
    channel payment_channel_enum NOT NULL,
    gateway_code VARCHAR(32) NOT NULL,
    gateway_transaction_id VARCHAR(128),
    gateway_response_code VARCHAR(64),
    status transaction_status_enum NOT NULL DEFAULT 'INITIATED',
    customer_email VARCHAR(255),
    customer_reference VARCHAR(128),
    stored_payment_method_id UUID,
    metadata JSONB DEFAULT '{}'::jsonb, -- Universal payload for any app (user ID, order ID, creator ID, etc.)
    error_code VARCHAR(64),
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for high-frequency queries
CREATE UNIQUE INDEX idx_pay_trans_tnt_idemp 
    ON payment_transactions(tenant_id, idempotency_key) 
    WHERE idempotency_key IS NOT NULL;

CREATE INDEX idx_pay_trans_mch_created 
    ON payment_transactions(merchant_account_id, created_at DESC);

CREATE INDEX idx_pay_trans_gw_lookup 
    ON payment_transactions(gateway_code, gateway_transaction_id);

-- Real-Time Cascading Audit Table
CREATE TABLE cascade_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_transaction_id UUID NOT NULL REFERENCES payment_transactions(id) ON DELETE CASCADE,
    attempt_number INT NOT NULL,
    gateway_code VARCHAR(32) NOT NULL,
    status VARCHAR(32) NOT NULL, -- 'SUCCESS', 'DECLINED', 'ERROR'
    raw_response_code VARCHAR(64),
    normalized_error_code VARCHAR(64),
    latency_ms INT NOT NULL,
    attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_cascade_trans_id ON cascade_attempts(payment_transaction_id);

-- Refunds Table
CREATE TABLE refund_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_transaction_id UUID NOT NULL REFERENCES payment_transactions(id),
    refund_reference VARCHAR(64) NOT NULL UNIQUE,
    idempotency_key VARCHAR(128),
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    currency VARCHAR(8) NOT NULL,
    gateway_refund_id VARCHAR(128),
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    reason VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_refund_trans_orig_id 
    ON refund_transactions(payment_transaction_id);

-- Outbound Notification Audit Log
CREATE TABLE outbound_callbacks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_transaction_id UUID NOT NULL REFERENCES payment_transactions(id),
    target_url TEXT NOT NULL,
    event_type VARCHAR(64) NOT NULL,
    payload JSONB NOT NULL,
    response_status_code INT,
    response_body TEXT,
    retry_count INT NOT NULL DEFAULT 0,
    max_retries INT NOT NULL DEFAULT 5,
    next_retry_at TIMESTAMPTZ,
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING', -- PENDING, DELIVERED, EXHAUSTED
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_callbacks_pending 
    ON outbound_callbacks(status, next_retry_at) 
    WHERE status = 'PENDING';
```
