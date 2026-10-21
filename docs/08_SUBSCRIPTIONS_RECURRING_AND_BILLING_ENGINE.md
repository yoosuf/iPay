# 08 — Subscriptions, Recurring & Billing Engine

## 1. Executive Summary

A modern, universal payment service must support flexible recurring revenue models across any application type:
- **Creator & Fan Platforms:** Tiered monthly memberships, paid pay-per-view renewals, tip subscriptions.
- **SaaS & Enterprise Apps:** Monthly/annual licenses, seat-based billing, usage-based metered billing, freemium-to-paid conversions.
- **E-Commerce & Retail Subscriptions:** Box-of-the-month recurring product replenishment, installment plans (Buy-Now-Pay-Later/BNPL).
- **Digital Media & Gaming:** Season passes, VIP perks, automated wallet top-ups.

**HS Payment Services** (`hs_payment_engine`) provides a headless, event-driven subscription engine that orchestrates recurring token charges, proration calculations, grace periods, and intelligent dunning retries without requiring external billing monoliths.

---

## 2. Subscription Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> TRIALING : Sign up with Trial
    [*] --> ACTIVE : First Billing Succeeded
    
    TRIALING --> ACTIVE : Trial Ended & Payment Captured
    TRIALING --> CANCELLED : Trial Expired / User Cancelled
    
    ACTIVE --> PAST_DUE : Renewal Failed (Enter Dunning)
    PAST_DUE --> ACTIVE : Smart Retry Succeeded / Card Updated
    PAST_DUE --> UNPAID : Dunning Max Attempts Reached
    
    ACTIVE --> PAUSED : Customer Vacation / Pause
    PAUSED --> ACTIVE : Resume Subscription
    
    ACTIVE --> CANCELLED : Voluntary Cancellation / At Period End
    UNPAID --> CANCELLED : Auto-Cancelled by Platform
    
    CANCELLED --> [*]
```

### State Definitions
- **`TRIALING`**: Customer has access under free trial. Stored payment method is tokenized and verified.
- **`ACTIVE`**: Subscription is in good standing, current billing period is paid.
- **`PAST_DUE`**: Automatic renewal failed. Subscription remains accessible during configured grace period while smart dunning retries run.
- **`PAUSED`**: Billing and service temporarily suspended at customer or merchant request.
- **`UNPAID`**: All dunning retries exhausted. Access revoked; waiting for customer payment intervention.
- **`CANCELLED`**: Permanently terminated. No further charges will occur.

---

## 3. Data Model & Database DDL

```mermaid
erDiagram
    MERCHANT_ACCOUNT ||--o{ SUBSCRIPTION_PLAN : defines
    SUBSCRIPTION_PLAN ||--o{ CUSTOMER_SUBSCRIPTION : subscribes
    CUSTOMER_SUBSCRIPTION ||--o{ SUBSCRIPTION_INVOICE : generates
    SUBSCRIPTION_INVOICE ||--|| PAYMENT_TRANSACTION : settles
    CUSTOMER_SUBSCRIPTION ||--|| STORED_PAYMENT_METHOD : charges

    SUBSCRIPTION_PLAN {
        uuid id PK
        uuid merchant_account_id FK
        string plan_code UK
        string name
        decimal amount
        string currency
        string interval "DAY, WEEK, MONTH, YEAR"
        int interval_count "e.g. 1, 3, 12"
        int trial_days
        boolean is_active
        jsonb metadata
    }

    CUSTOMER_SUBSCRIPTION {
        uuid id PK
        uuid tenant_id FK
        uuid merchant_account_id FK
        uuid plan_id FK
        uuid stored_payment_method_id FK
        string subscription_reference UK
        string customer_reference
        string customer_email
        string status "TRIALING, ACTIVE, PAST_DUE, PAUSED, UNPAID, CANCELLED"
        timestamp current_period_start
        timestamp current_period_end
        timestamp trial_end
        timestamp cancel_at
        int dunning_attempt_count
        timestamp next_billing_at
        jsonb metadata
    }

    SUBSCRIPTION_INVOICE {
        uuid id PK
        uuid subscription_id FK
        string invoice_number UK
        decimal amount_due
        decimal amount_paid
        string currency
        string status "DRAFT, OPEN, PAID, UNCOLLECTIBLE, VOID"
        uuid payment_transaction_id FK
        timestamp due_date
        timestamp paid_at
    }
```

---

## 4. Smart Dunning & Intelligent Retry Schedules

Failed recurring charges (due to temporary card limits, server timeouts, or insufficient funds) cause catastrophic subscriber churn if handled naïvely.

HS Payment Services incorporates **Smart Dunning**:
1. **Cascade First:** On renewal failure, the engine automatically attempts fallback acquirers via the smart routing cascade.
2. **Exponential Optimized Schedule:** If all acquirers soft decline, subsequent charges are scheduled automatically via BullMQ:
   - **Attempt 1:** +12 hours (catches overnight balance replenishments)
   - **Attempt 2:** +48 hours (catches payday cycles)
   - **Attempt 3:** +5 days
   - **Attempt 4:** +7 days (Final attempt before marking `UNPAID`)
3. **Card Account Updater:** Seamlessly queries card brand network tokens (Visa VTS / Mastercard MDES) to update expired cards without interrupting service.

---

## 5. Universal Subscription Endpoints

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/v1/subscriptions/plans` | Create a recurring billing plan |
| `POST` | `/api/v1/subscriptions` | Create a new subscription for a customer token |
| `GET` | `/api/v1/subscriptions/:ref` | Retrieve subscription status, current period, and invoices |
| `PATCH`| `/api/v1/subscriptions/:ref/upgrade` | Upgrade/downgrade subscription tier with automatic proration |
| `POST` | `/api/v1/subscriptions/:ref/cancel` | Cancel subscription (immediate or at period end) |

---

## 6. Domain-Driven Design (DDD) Implementation

```text
src/modules/subscriptions/
├── domain/
│   ├── aggregates/
│   │   └── subscription.aggregate.ts           # SubscriptionAggregate (FSM, renewal, dunning invariants)
│   ├── value-objects/
│   │   └── billing-cycle.value-object.ts       # BillingCycle (Interval calculation)
│   ├── strategies/
│   │   ├── dunning-strategy.interface.ts       # IDunningStrategy (OCP contract)
│   │   └── exponential-backoff-dunning.strategy.ts # Exponential backoff schedule (24h, 48h, 72h, 120h)
│   ├── events/
│   │   └── subscription-domain-events.ts       # Created, Renewed, PastDue, Unpaid, Canceled
│   └── ports/
│       └── subscription-repository.port.ts     # SUBSCRIPTION_REPOSITORY (DIP)
├── infrastructure/
│   └── typeorm-subscription.repository.ts      # TypeORM persistence adapter
├── controllers/
│   └── subscriptions.controller.ts             # REST API endpoints
└── subscriptions.service.ts                    # Application orchestrator
```

