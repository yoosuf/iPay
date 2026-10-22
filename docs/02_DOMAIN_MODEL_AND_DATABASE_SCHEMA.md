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
        string channel "CARD_PRESENT, WEB_PAY, TOKEN_PAY, QR, APM_INSTANT, CRYPTO, DIGITAL_WALLET"
        string gateway_code
        string gateway_transaction_id
        string status "INITIATED, PENDING, AUTHORIZED, CAPTURED, DECLINED, FAILED, VOIDED, PARTIALLY_REFUNDED, REFUNDED"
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
    INITIATED --> DECLINED: Pre-Auth Soft / Hard Decline
    INITIATED --> FAILED: Validation / Lock Contention / Gateway Unavailable
    
    PENDING --> AUTHORIZED: 2-Step Auth Successful (Funds Reserved)
    PENDING --> CAPTURED: 1-Step Sale Successful (Synchronous or Webhook)
    PENDING --> DECLINED: Soft/Hard Decline (Cascades Exhausted)
    PENDING --> FAILED: Gateway Timeout / System Exception

    AUTHORIZED --> CAPTURED: Capture Request Received
    AUTHORIZED --> VOIDED: Void / Cancel Authorization

    CAPTURED --> PARTIALLY_REFUNDED: Partial Refund Executed
    PARTIALLY_REFUNDED --> PARTIALLY_REFUNDED: Subsequent Partial Refund
    PARTIALLY_REFUNDED --> REFUNDED: Total Amount Refunded
    CAPTURED --> REFUNDED: Full Refund Executed

    DECLINED --> [*]
    FAILED --> [*]
    VOIDED --> [*]
    REFUNDED --> [*]
```

### State Definitions
- **`INITIATED`**: Payment intent created and validated locally, prior to external network call.
- **`PENDING`**: Request in-flight to external payment gateway (or waiting for customer completion on hosted web/QR/blockchain).
- **`AUTHORIZED`**: Funds reserved on cardholder account (pre-auth). Requires capture step.
- **`CAPTURED`**: Settlement confirmed. Transaction is successful and irreversible except via refund.
- **`DECLINED`**: Transaction declined by acquirer or issuing bank (insufficient funds, do not honor, expired card).
- **`FAILED`**: Network timeout, unhandled gateway error, or system-level exception.
- **`VOIDED`**: Prior authorization cancelled before settlement.
- **`PARTIALLY_REFUNDED`**: Portion of original captured amount refunded ($refunded < $captured).
- **`REFUNDED`**: Full original captured amount refunded ($refunded == $captured).

---

## 3. Database Tables & DDL Specification (PostgreSQL 16)

```sql
-- Enums
CREATE TYPE payment_channel_enum AS ENUM (
    'CARD_PRESENT', 'WEB_PAY', 'TOKEN_PAY', 'QR', 'APM_INSTANT', 'CRYPTO', 'DIGITAL_WALLET'
);

CREATE TYPE transaction_status_enum AS ENUM (
    'INITIATED', 'PENDING', 'AUTHORIZED', 'CAPTURED', 'DECLINED',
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

-- General Ledger Accounts & Double-Entry Postings
CREATE TABLE ledger_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    account_code VARCHAR(64) NOT NULL UNIQUE,
    account_name VARCHAR(128) NOT NULL,
    type VARCHAR(32) NOT NULL, -- 'CREATOR_WALLET', 'PLATFORM_COMMISSION', 'GATEWAY_CLEARING', 'RESERVE_HOLD'
    currency VARCHAR(8) NOT NULL DEFAULT 'USD',
    balance NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    available_for_payout NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE ledger_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    journal_id VARCHAR(64) NOT NULL,
    account_code VARCHAR(64) NOT NULL REFERENCES ledger_accounts(account_code),
    direction VARCHAR(16) NOT NULL, -- 'DEBIT', 'CREDIT'
    amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
    currency VARCHAR(8) NOT NULL,
    transaction_reference VARCHAR(64) NOT NULL,
    narration VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_ledger_entries_jrn ON ledger_entries(journal_id);
CREATE INDEX idx_ledger_entries_acct ON ledger_entries(account_code, created_at DESC);

-- Subscriptions & Recurring Billing
CREATE TABLE subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    merchant_account_code VARCHAR(64) NOT NULL,
    customer_reference VARCHAR(128) NOT NULL,
    plan_code VARCHAR(64) NOT NULL,
    amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
    currency VARCHAR(8) NOT NULL DEFAULT 'USD',
    billing_interval VARCHAR(32) NOT NULL DEFAULT 'MONTHLY', -- 'DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'
    status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE', -- 'ACTIVE', 'PAST_DUE', 'DUNNING', 'CANCELED', 'EXPIRED'
    stored_payment_method_token VARCHAR(128),
    dunning_attempts INT NOT NULL DEFAULT 0,
    next_billing_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_subscriptions_next_bill ON subscriptions(status, next_billing_at) WHERE status = 'ACTIVE' OR status = 'PAST_DUE';

-- Disputes & Fraud Mitigation
CREATE TABLE disputes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    dispute_reference VARCHAR(64) NOT NULL UNIQUE,
    transaction_reference VARCHAR(64) NOT NULL,
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    currency VARCHAR(8) NOT NULL DEFAULT 'USD',
    reason_code VARCHAR(64) NOT NULL DEFAULT 'FRAUD_UNRECOGNIZED',
    status VARCHAR(32) NOT NULL DEFAULT 'PRE_ALERT_RECEIVED', -- 'PRE_ALERT_RECEIVED', 'DEFLECTED_AUTO_REFUNDED', 'CHARGEBACK_OPEN', 'REPRESENTMENT_SUBMITTED', 'WON', 'LOST'
    source VARCHAR(32) NOT NULL DEFAULT 'ETHOCA', -- 'ETHOCA', 'VERIFI', 'VISA_VROL', 'MASTERCARD_MCOM'
    has_3ds_liability_shift BOOLEAN NOT NULL DEFAULT FALSE,
    evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_disputes_ref ON disputes(dispute_reference);
CREATE INDEX idx_disputes_tx ON disputes(transaction_reference);
```

---

## 4. Domain-Driven Design (DDD) & SOLID Mapping

| DDD Pattern | Architectural Component | Responsibility & Invariants |
| :--- | :--- | :--- |
| **Aggregate Root** | `PaymentTransactionAggregate` | Encapsulates FSM states, cascade attempts, and dispatches domain events (`TransactionCapturedDomainEvent`, `TransactionDeclinedDomainEvent`). |
| **Aggregate Root** | `JournalEntryAggregate` | Guarantees balanced double-entry accounting invariant ($\sum \text{Debits} = \sum \text{Credits}$ down to the minor unit). |
| **Aggregate Root** | `SubscriptionAggregate` | Manages recurring renewal cycles, dunning retries, and automated cancellations. |
| **Aggregate Root** | `DisputeAggregate` | Controls Ethoca/Verifi pre-alert deflection refunds and 3DS liability shift evidence representment. |
| **Value Object** | `Money` | Integer minor-unit arithmetic, same-currency assertions, zero-decimal support (JPY). |
| **Value Object** | `TransactionReference` | Formatting and uniqueness invariants. |
| **Value Object** | `CardSummary` | PCI-DSS SAQ-A compliant masking (`411111******1111`) and digital wallet tokens. |
| **Value Object** | `PostingLine` | Direction (`DEBIT`/`CREDIT`), immutable money, accountCode. |
| **Value Object** | `BillingCycle` | Renewal intervals and exact next billing calculation. |
| **Repository Port (DIP)**| `PaymentTransactionRepositoryPort` | Domain persistence interface decoupled from TypeORM. |
| **Repository Port (DIP)**| `LedgerRepositoryPort` | Domain persistence interface for accounts, journals, and atomic payouts. |
| **Repository Port (DIP)**| `SubscriptionRepositoryPort` | Domain persistence interface for subscription records. |
| **Repository Port (DIP)**| `DisputeRepositoryPort` | Domain persistence interface for disputes and evidence. |
| **Strategy Pattern (OCP)** | `RoutingRuleStrategy` | Pluggable rule evaluation (Domestic BIN, Digital Wallets, Creators). |
| **Strategy Pattern (OCP)** | `IDunningStrategy` | Pluggable soft-decline dunning retry schedules (`ExponentialBackoffDunningStrategy`). |

