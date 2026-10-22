# 09 — Marketplaces, Split Payments & Payouts Engine

## 1. Executive Summary

Modern applications rarely operate on simple 1-to-1 merchant transactions. High-growth business models require multi-party revenue distribution:
- **Creator & Fan Platforms (e.g., OnlyFans, Substack, Patreon):** 80% to content creator, 20% platform fee, with tip distribution and referral splits.
- **Multi-Vendor Marketplaces (e.g., Amazon/Etsy-style):** Single customer basket checkout split dynamically across multiple independent sellers.
- **On-Demand & Gig Platforms (e.g., Ride-share, Delivery):** Instant payout to service provider, platform commission deduction, and tips.
- **Affiliate & Partner Networks:** Automated real-time rev-share splits upon transaction capture.

**HS Payment Services** (`hs_payment_engine`) features a **Split Payments & Automated Payouts Engine** that provides double-entry ledger balance tracking, fee deductions, and global multi-rail payouts.

---

## 2. Multi-Party Split Architecture

```mermaid
flowchart TD
    BUYER["End Customer / Fan / Buyer<br/>(Pays $100.00)"] --> ENGINE["HS Payment Engine<br/>(Captures $100.00 via Smart Routing)"]
    
    subgraph SplitLogic["Automated Ledger Split"]
        ENGINE --> FEE["Platform Fee (e.g. 20% = $20.00)<br/>-> Credited to Platform Balance"]
        ENGINE --> VENDOR["Vendor / Creator Balance (80% = $80.00)<br/>-> Held in Available / Pending Ledger"]
        ENGINE --> AFFILIATE["Optional Partner Split (e.g. 5%)<br/>-> Referral Ledger"]
    end

    subgraph PayoutRails["Global Payout Rails (Mass Disbursements)"]
        VENDOR --> PAY_ACH["US Domestic ACH / Wire"]
        VENDOR --> PAY_SEPA["EU SEPA Instant"]
        VENDOR --> PAY_CRYPTO["Crypto Rail: USDT (TRC-20, Polygon) / USDC"]
        VENDOR --> PAY_PAXUM["Paxum / MassPay / E-Wallets"]
        VENDOR --> PAY_PIX["Brazil Pix Direct"]
    end
```

---

## 3. Split Payment Request Specification

When initiating a charge via `POST /api/v1/payments/charges`, client applications can provide a `splits` array:

```json
{
  "merchantAccountCode": "MA_PLATFORM_MASTER",
  "amount": 100.00,
  "currency": "USD",
  "channel": "WEB_PAY",
  "transactionReference": "ORD-20261021-44910",
  "description": "Creator Video Subscription & Digital Art Pack",
  "splits": [
    {
      "recipientMerchantAccountCode": "MA_CREATOR_ALICE",
      "amount": 80.00,
      "type": "PERCENTAGE_SHARE",
      "description": "Creator primary earnings (80%)"
    },
    {
      "recipientMerchantAccountCode": "MA_PLATFORM_FEES",
      "amount": 20.00,
      "type": "PLATFORM_COMMISSION",
      "description": "Platform processing and hosting fee (20%)"
    }
  ],
  "metadata": {
    "creatorId": "CR-ALICE-99",
    "fanId": "FAN-5512",
    "contentId": "VID-10492"
  }
}
```

---

## 4. Ledger & Payout Data Model

```mermaid
erDiagram
    MERCHANT_ACCOUNT ||--o{ RECIPIENT_WALLET : owns
    PAYMENT_TRANSACTION ||--o{ TRANSACTION_SPLIT : distributes
    TRANSACTION_SPLIT ||--|| RECIPIENT_WALLET : credits
    RECIPIENT_WALLET ||--o{ PAYOUT_TRANSACTION : disburses

    RECIPIENT_WALLET {
        uuid id PK
        uuid merchant_account_id FK
        string currency
        decimal available_balance
        decimal pending_balance
        decimal reserved_balance "Dispute / Chargeback reserve"
        timestamp updated_at
    }

    TRANSACTION_SPLIT {
        uuid id PK
        uuid payment_transaction_id FK
        uuid recipient_wallet_id FK
        decimal amount
        string currency
        string split_type "VENDOR_EARNINGS, PLATFORM_FEE, AFFILIATE_SHARE"
        string status "PENDING, AVAILABLE, REVERSED"
        timestamp created_at
    }

    PAYOUT_TRANSACTION {
        uuid id PK
        uuid recipient_wallet_id FK
        string payout_reference UK
        decimal amount
        string currency
        string payout_rail "ACH, SEPA, USDT_TRC20, PAXUM, PIX"
        jsonb destination_details "Bank IBAN, Routing No, Crypto Address"
        string status "INITIATED, IN_TRANSIT, COMPLETED, FAILED"
        timestamp created_at
        timestamp completed_at
    }
```

---

## 5. Global Payout Rails

1. **Local Bank Transfer:**
   - **United States:** Automated Clearing House (ACH) & FedNow Instant.
   - **Europe:** SEPA Credit Transfer & SEPA Instant (EUR).
   - **United Kingdom:** Faster Payments (BACS / FPS).
   - **Brazil:** Pix Instant Outward Disbursement.
2. **Global Mass E-Wallets:**
   - Paxum, MassPay, ePayService, Tipalti.
3. **Crypto / Stablecoin Rails (Web3 Un-blockable Disbursements):**
   - Direct automated payout in **USDT (TRC-20, Polygon, Solana)** or **USDC**.
   - Zero international wire fees, instant settlement, and immune to cross-border banking restrictions on creators and vendors.

---

## 6. Payout API Endpoints

| Method | Path | Description |
|---|---|---|
| `GET`  | `/api/v1/ledger/accounts/:accountCode/balance` | Retrieve real-time double-entry ledger balance and available payout funds |
| `POST` | `/api/v1/ledger/accounts/:accountCode/payouts` | Disburse creator payout funds to external destination rail (LOCAL_BANK, SEPA, CRYPTO_USDT, PAYPAL) |

---

## 7. Domain-Driven Design (DDD) & Double-Entry Accounting Architecture

```text
src/modules/ledger/
├── domain/
│   ├── aggregates/
│   │   └── journal-entry.aggregate.ts          # JournalEntryAggregate (Strict Invariant: sum(Debits) == sum(Credits))
│   ├── value-objects/
│   │   └── posting-line.value-object.ts        # PostingLine (AccountCode, Direction, Money, Narration)
│   ├── events/
│   │   └── ledger-domain-events.ts             # JournalEntryCreatedDomainEvent, PayoutDisbursedDomainEvent
│   └── ports/
│       └── ledger-repository.port.ts           # LEDGER_REPOSITORY (DIP)
├── infrastructure/
│   └── typeorm-ledger.repository.ts            # TypeORM persistence adapter (SELECT FOR UPDATE row-locking)
├── controllers/
│   └── ledger.controller.ts                    # REST API endpoints (/accounts/:accountCode/balance, /payouts)
├── listeners/
│   └── payment-ledger.listener.ts              # Asynchronous event listener on PaymentCapturedEvent
└── ledger.service.ts                           # Multi-party split and payout orchestrator
```

