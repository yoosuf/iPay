# 10 — Fraud Prevention, Disputes & Chargeback Mitigation

## 1. Executive Summary

For any global digital application—particularly creator platforms, SaaS, gaming, and digital marketplaces—**chargeback risk is an existential threat**:
- Visa and Mastercard enforce strict dispute monitoring programs:
  - **Visa Acquirer Monitoring Program (VAMP):** 0.9% dispute ratio / 100 disputes per month.
  - **Mastercard Excessive Chargeback Program (ECP):** 1.0% dispute ratio.
- Breaching these thresholds leads to monthly fines ($10,000–$100,000+), mandatory processing reserves, and MID termination.

**HS Payment Services** (`hs_payment_engine`) embeds a multi-layered **Defense-in-Depth Fraud & Chargeback Architecture**:
1. **Pre-Authorization:** Risk Scoring, Velocity Checks & Device Profiling.
2. **In-Flight:** Dynamic 3DS2 Strong Customer Authentication (SCA) for Liability Shift.
3. **Pre-Dispute Alerts:** Automated real-time refund triggers via Ethoca and Verifi CDRN.
4. **Post-Dispute:** Evidence aggregation and automated representment defense.

---

## 2. Chargeback Defense Flow

```mermaid
flowchart TD
    TX["Incoming Transaction Request"] --> RISK["1. Pre-Auth Risk Engine<br/>(Card Velocity, Proxy/VPN, Geolocation, BIN Check)"]
    
    RISK -->|High Risk > 85/100| BLOCK["Block Transaction<br/>(Protect MID Reputation)"]
    RISK -->|Medium Risk (40-85)| 3DS["2. Dynamic 3DS2 Challenge<br/>(Frictionless SCA or OTP Step-up)"]
    RISK -->|Low Risk < 40| AUTH["Direct Authorization<br/>(Frictionless Checkout)"]

    3DS -->|3DS Authenticated| SHIFT["Liability Shift to Issuing Bank<br/>(Fraud Chargebacks Shifted to Issuer)"]
    SHIFT --> AUTH
    3DS -->|3DS Failed| DECLINE["Decline Transaction"]

    AUTH --> CAPTURED["Transaction Captured"]

    subgraph PostTransactionAlerts["3. Early Warning Alert Networks (Pre-Chargeback)"]
        CAPTURED -.-> ALERT["Ethoca / Verifi Alert Arrives<br/>(Customer contacted bank before filing formal dispute)"]
        ALERT --> AUTO_REFUND["Automated Instant Refund<br/>(Defuses Dispute: 0% Chargeback Count Recorded!)"]
    end

    subgraph FormalDisputes["4. Formal Dispute & Representment"]
        CAPTURED -.-> DISPUTE["Formal Dispute Ingested (Webhook)"]
        DISPUTE --> EVIDENCE["Evidence Pack Generated<br/>(IP Logs, Access Timestamps, Delivery Proof, TOS)"]
        EVIDENCE --> REPRESENTMENT["Automated Representment to Acquirer"]
    end
```

---

## 3. Dynamic 3D Secure 2 (3DS2) & Liability Shift

### Why 3DS2 Matters
Under EMV 3DS protocols, if a transaction is challenged or frictionless SCA is verified:
- **The financial liability for fraudulent chargebacks (`Reason Code 10.4: Other Fraud`) moves from the Merchant to the Card Issuing Bank.**
- The transaction cannot be charged back under fraud reason codes.

### Dynamic 3DS Engine Evaluation Matrix
```typescript
export function shouldTrigger3DS(req: RiskEvaluationRequest): boolean {
  // 1. Mandatory PSD2 Regulatory Mandate (European Economic Area / UK cards)
  if (req.isEeaOrUkCard && !req.isMerchantInitiated) {
    return true;
  }

  // 2. High Risk Score Threshold
  if (req.riskScore >= 60) {
    return true;
  }

  // 3. High Value Non-Domestic Transaction
  if (req.amount > 250 && req.isCrossBorder) {
    return true;
  }

  // 4. Low risk domestic: Request Frictionless Exemption
  return false;
}
```

---

## 4. Early Warning Alert Integration (Ethoca & Verifi)

Early Warning Alerts allow HS Payment Services to **intercept disputes before they become formal chargebacks**:
1. When a cardholder calls their bank claiming unauthorized billing, the bank broadcasts an alert through **Ethoca** or **Verifi CDRN**.
2. HS Payment Services receives the alert via webhook within 2–4 hours.
3. The engine automatically issues an **Instant Pre-Emptive Refund** and revokes access to the digital subscription or creator content.
4. **Result:** The dispute is closed as refunded. **No chargeback is logged against the merchant's MID.**

---

## 5. Dispute Data Model & Database DDL

```mermaid
erDiagram
    PAYMENT_TRANSACTION ||--o{ DISPUTE_RECORD : receives
    DISPUTE_RECORD ||--o{ DISPUTE_EVIDENCE : contains

    DISPUTE_RECORD {
        uuid id PK
        uuid payment_transaction_id FK
        string dispute_reference UK
        string gateway_dispute_id
        decimal amount_disputed
        string currency
        string reason_code "10.4 Fraud, 13.1 Not Received, etc."
        string status "NEEDS_RESPONSE, UNDER_REVIEW, WON, LOST"
        timestamp due_by
        timestamp created_at
    }

    DISPUTE_EVIDENCE {
        uuid id PK
        uuid dispute_record_id FK
        string evidence_type "ACCESS_LOGS, CUSTOMER_COMMUNICATION, TOS_ACCEPTANCE, RECEIPT"
        string document_url
        jsonb metadata
        timestamp uploaded_at
    }
```

---

## 6. Dispute Management Endpoints

| Method | Path | Description |
|---|---|---|
| `GET`  | `/api/v1/disputes` | List all open disputes across all acquirers with filtering |
| `GET`  | `/api/v1/disputes/:disputeRef` | Retrieve dispute details, cardholder claim, and deadline |
| `POST` | `/api/v1/disputes/:disputeRef/evidence` | Submit automated evidence pack for representment |
| `GET`  | `/api/v1/disputes/metrics/ratio` | Monitor live chargeback ratio vs. Visa/Mastercard 0.9% threshold |

---

## 7. Domain-Driven Design (DDD) Implementation

```text
src/modules/disputes/
├── domain/
│   ├── aggregates/
│   │   └── dispute.aggregate.ts                # DisputeAggregate (Pre-alert deflection, 3DS liability shift evidence)
│   ├── events/
│   │   └── dispute-domain-events.ts            # DisputeIngested, DisputeDefused, EvidenceSubmitted, Resolved
│   └── ports/
│       └── dispute-repository.port.ts          # DISPUTE_REPOSITORY (DIP)
├── infrastructure/
│   └── typeorm-dispute.repository.ts           # TypeORM persistence adapter
├── controllers/
│   └── disputes.controller.ts                  # REST API endpoints (/alerts, /evidence, /:ref)
└── disputes.service.ts                         # Ingestion, deflection, and representment orchestrator
```

