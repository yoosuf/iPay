# 07 — Global Payment Orchestration & Smart Routing Engine

## 1. Executive Overview: Universal High-Conversion Routing Architecture

Any global digital application—whether an **Enterprise SaaS**, a **Creator/Fan Media Platform**, an **International E-Commerce Marketplace**, or a **High-Velocity Mobile App**—faces severe payment conversion challenges:
1. **Aggressive Bank Declines & Cross-Border Friction:** Issuing banks frequently block transactions processed by cross-border or unfamiliar acquirers.
2. **Single-Point-of-Failure (SPOF) Risk:** Relying on a single PSP (e.g., just Stripe or PayPal) is fatal; account freezes, downtime, or policy shifts can halt business overnight.
3. **Card Brand Thresholds:** Chargeback ratios exceeding 0.9% trigger Visa/Mastercard monitoring programs (VAMP/ECP) and catastrophic fines.

### Core Tenet: "Never-Be-A-Blocker"
Payment processing must **never** be a blocker for conversion across any application. If a user enters valid payment details, the system guarantees the highest possible probability of capture through **Smart Dynamic Routing, Real-Time Cascading (Multi-Acquirer Failover), and Un-blockable Alternative Payment Rails (APMs & Crypto)**.

---

## 2. High-Level Orchestration Flow

```mermaid
flowchart TD
    REQ["Incoming Payment Request<br/>(Card / APM / Crypto)"] --> BIN["1. BIN & Risk Enrichment Engine<br/>(Country, Card Brand, Issuer, Risk Score)"]
    BIN --> ROUTE["2. Smart Routing Decision Engine<br/>(Match Optimal Acquirer by Rules & Health)"]
    
    subgraph RoutingEngine["Decision Matrix"]
        R1["Geography (Domestic vs Cross-Border)"]
        R2["Interchange Fee / Cost"]
        R3["MID Quota & Chargeback Ratio"]
        R4["Real-Time Acquirer Latency & Health"]
    end
    
    ROUTE -.-> RoutingEngine
    ROUTE --> ACQ1["Primary Acquirer<br/>(e.g., Checkout.com / Domestic MID)"]
    
    ACQ1 -->|Success (200)| CAPTURED["Transaction Captured<br/>(Return Success)"]
    ACQ1 -->|Hard Decline: Stolen / Lost| DECLINED["Permanent Decline<br/>(Do Not Retry)"]
    ACQ1 -->|Soft Decline / Timeout / 5xx| CASCADE["3. Real-Time Cascading Fallback"]
    
    CASCADE --> ACQ2["Secondary Acquirer<br/>(e.g., Nuvei / CCBill / Segpay)"]
    ACQ2 -->|Success| CAPTURED
    ACQ2 -->|Soft Decline| ACQ3["Tertiary Acquirer / 3DS Retry"]
    ACQ3 -->|Success| CAPTURED
    ACQ3 -->|All Card Acquirers Failed| APM["4. Frictionless Fallback Offer<br/>(Local APMs: Pix, UPI, iDEAL or Crypto USDT)"]
```

---

## 3. The 4 Pillars of Smart Routing

### Pillar 1: BIN-Based Domestic Routing
- **Problem:** Processing a UK or EU card through a US domestic acquirer incurs cross-border fees (1.5-2.5%) and results in ~12-18% higher bank decline rates.
- **Solution:**
  - Extract the first 6-8 digits of the card (BIN/IIN).
  - Resolve issuing bank country, currency, card tier (Debit vs Credit, Consumer vs Commercial).
  - Automatically route EU cards to EU-licensed acquirers (e.g., Adyen/Checkout EU), US cards to US acquirers, LatAm cards to dLocal, etc.

### Pillar 2: Real-Time Multi-Acquirer Cascading
When a primary acquirer returns a **Soft Decline**, the payment engine does not reject the customer. Instead, it transparently hands the request to the next best acquirer in milliseconds:

| Decline Category | Raw PSP Codes | Action |
|---|---|---|
| **Soft Decline (Retryable)** | `05 Do Not Honor`, `91 Issuer Unavailable`, `96 System Error`, `Gateway Timeout`, `504` | **Immediate Cascade** to secondary acquirer with zero friction |
| **3DS Challenge Required** | `Soft decline (3DS required)`, `PSD2 step-up` | Initiate frictionless 3DS2 challenge flow |
| **Hard Decline (Terminal)** | `04 Pick Up Card`, `14 Invalid Card Number`, `41 Lost Card`, `43 Stolen Card`, `Fraud Suspected` | **Abort Immediately** (No cascade; prevents card brand penalties) |
| **Insufficient Funds** | `51 Insufficient Funds` | Option to prompt user or attempt secondary micro-auth |

### Pillar 3: MID Volume Balancing & Chargeback Mitigation
- Platforms balance transactions across multiple MIDs (Merchant Identification Numbers):
  - **Volume Caps:** Distribute volume (e.g., 50% Acquirer A, 30% Acquirer B, 20% Acquirer C).
  - **Chargeback Dispersion:** If Acquirer A's monthly chargeback ratio approaches 0.65%, throttle volume and shift traffic to pristine MIDs to stay far below the 0.9% Visa threshold.

### Pillar 4: Digital Wallets (Apple Pay & Google Pay), APMs & Un-blockable Rails
For frictionless one-click checkout and regions where credit cards encounter friction:
1. **Digital Wallets (Apple Pay & Google Pay):**
   - **Biometric Cryptographic Authentication:** Apple Pay (Touch ID / Face ID) and Google Pay (Android Biometrics / Device Screen Lock) generate dynamic cryptograms (CAVV/AAV) with Electronic Commerce Indicators (`ECI 05` or `07`).
   - **Automatic SCA Exemption & Fraud Liability Shift:** In the European Union (PSD2) and globally, biometric authorization satisfies Strong Customer Authentication (SCA) automatically without clunky 3DS redirects, achieving 98%+ authorization rates.
   - **Smart Routing & Cascading:** Routed dynamically across Tier-1 acquirers (`STRIPE` -> `CHECKOUT` -> `NUVEI`) via `RULE_DIGITAL_WALLET_APPLE_PAY` and `RULE_DIGITAL_WALLET_GOOGLE_PAY`.
2. **Local Payment Rails:**
   - **Brazil:** Pix (instant QR/key transfer, 0% chargeback risk).
   - **India:** UPI (GooglePay / PhonePe / Paytm).
   - **Europe:** iDEAL (Netherlands), Bancontact (Belgium), Sofort/Klarna, SEPA Instant.
3. **Cryptocurrency Rails (Web3 Non-Custodial / Custodial):**
   - Direct USDT/USDC (TRC20, Polygon, Solana, Ethereum) via gateways (NOWPayments, BitPay, or internal non-custodial wallet sweepers).
   - Immune to bank chargebacks, freeze orders, or cross-border payment rails blocks.

---

## 4. Routing Engine Data Model & Strategy Rules

```mermaid
erDiagram
    MERCHANT_ACCOUNT ||--o{ ROUTING_RULE : configures
    ROUTING_RULE ||--o{ ROUTING_TARGET : priorities
    ROUTING_TARGET ||--|| GATEWAY_CONFIG : links
    PAYMENT_TRANSACTION ||--o{ CASCADE_ATTEMPT : audits

    ROUTING_RULE {
        uuid id PK
        uuid merchant_account_id FK
        string rule_name
        int priority "1 to 100"
        jsonb conditions "currency, country, bin_range, amount_min, amount_max, risk_tier"
        boolean is_active
    }

    ROUTING_TARGET {
        uuid id PK
        uuid routing_rule_id FK
        uuid gateway_config_id FK
        int priority_order "1 (Primary), 2 (Secondary), 3 (Tertiary)"
        decimal volume_percentage "e.g. 70.00"
        boolean enable_cascade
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
```

---

## 5. Acquirer Health Circuit Breaker

To prevent cascading transactions into a degraded or down gateway:
1. **Metrics Sliding Window:** Track last 100 requests per gateway in Redis.
2. **Thresholds:**
   - Error Rate > 15% (HTTP 5xx or timeouts) OR
   - Average Latency > 3,500ms
3. **Circuit State:**
   - **Closed (Normal):** Gateway receives traffic as routed.
   - **Open (Tripped):** Gateway is bypassed automatically; all traffic routes to fallback acquirers.
   - **Half-Open (Canary):** Send 5% of traffic after 60 seconds cool-off to check recovery.
