---
name: payment-smart-routing-and-cascade
description: >-
  Implements multi-acquirer smart routing, real-time transaction cascading,
  BIN/geo-based least-cost routing, and circuit-breaker failovers. Use when
  designing resilient global payment flows, anti-decline pipelines, or alternative
  payment rail fallbacks (APMs & Crypto).
---

# Payment Smart Routing & Cascading Skill

## Purpose
This skill instructs agents on how to construct a resilient, high-conversion payment orchestration layer (POL) inspired by platforms like OnlyFans and global subscription services. Transactions must **never be blocked by single-provider downtime, regional bank friction, or soft declines**.

---

## 1. The Real-Time Cascading State Machine

When a charge attempt fails, the engine evaluates whether the failure is **cascadable** or a **hard terminal decline**:

```mermaid
flowchart TD
    TRY["Attempt Gateway A (Primary)"] --> RES{"Response Status"}
    RES -->|200 Success| OK["Captured"]
    RES -->|Hard Decline: Stolen, Lost, PickUp| FAIL["Final Decline (No Cascade)"]
    RES -->|Soft Decline / 5xx / Timeout / DoNotHonor| EVAL{"Cascade Enabled &<br/>Next Target Exists?"}
    
    EVAL -->|Yes| AUDIT["Log CASCADE_ATTEMPT to DB/Redis"]
    AUDIT --> TRY2["Attempt Gateway B (Secondary)"]
    TRY2 --> RES2{"Response Status"}
    RES2 -->|200 Success| OK
    RES2 -->|Soft Decline| EVAL2{"Next Target?"}
    EVAL2 -->|Yes| TRY3["Attempt Gateway C (Tertiary)"]
    EVAL2 -->|No| APM_PROMPT["Exhausted Card Acquirers:<br/>Offer APM / Crypto Rails"]
```

### Soft vs Hard Decline Decision Helper
```typescript
export function isCascadableDecline(errorCode: NormalizedErrorCode): boolean {
  const NON_CASCADABLE_ERRORS = [
    NormalizedErrorCode.INVALID_CARD_NUMBER,
    NormalizedErrorCode.INVALID_CVV,
    NormalizedErrorCode.EXPIRED_CARD,
    NormalizedErrorCode.FRAUD_SUSPECTED, // Protect merchant reputation
  ];

  return !NON_CASCADABLE_ERRORS.includes(errorCode);
}
```

---

## 2. Dynamic Routing Rule Evaluation Engine

The routing engine evaluates rules in descending priority (`priority: 1` evaluated first):

```typescript
export interface RoutingCondition {
  currency?: string[];         // e.g. ['USD', 'EUR', 'GBP']
  issuerCountry?: string[];    // e.g. ['US', 'GB', 'DE', 'BR']
  cardBrand?: string[];        // e.g. ['VISA', 'MASTERCARD', 'AMEX']
  cardType?: 'DEBIT' | 'CREDIT' | 'PREPAID';
  amountRange?: { min?: number; max?: number };
  channel?: 'CARD_PRESENT' | 'WEB_PAY' | 'TOKEN_PAY';
}

export interface SmartRoutingDecision {
  primaryGateway: IPaymentGatewayAdapter;
  fallbackChain: IPaymentGatewayAdapter[];
  require3DS: boolean;
  routingRuleMatched: string;
}
```

### Evaluation Steps:
1. **BIN Lookup:** Extract BIN (first 6-8 digits). Retrieve issuer country and card brand.
2. **Filter Matching Rules:** Scan active `RoutingRule` entities for the merchant account.
3. **Weight/Quota Check:** If a rule specifies a volume split (e.g. 70% Acquirer A, 30% Acquirer B), evaluate an atomic Redis counter (`INCR routing:volume:<rule_id> % 100`) to distribute traffic proportionally.
4. **Circuit Breaker Check:** If the chosen primary acquirer is marked `OPEN` (unhealthy), seamlessly elevate the first healthy fallback in the chain to primary.

---

## 3. Circuit Breaker Implementation (Redis-Backed)

```typescript
@Injectable()
export class AcquirerCircuitBreakerService {
  constructor(private readonly redis: Redis) {}

  async isGatewayHealthy(gatewayCode: string): Promise<boolean> {
    const state = await this.redis.get(`circuit:${gatewayCode}:state`);
    return state !== 'OPEN';
  }

  async recordResult(gatewayCode: string, isSuccess: boolean, latencyMs: number): Promise<void> {
    const key = `circuit:${gatewayCode}:metrics`;
    // Push result to sliding window (last 100 requests)
    await this.redis.lpush(key, isSuccess ? 1 : 0);
    await this.redis.ltrim(key, 0, 99);

    if (!isSuccess || latencyMs > 4000) {
      await this.evaluateTripCondition(gatewayCode);
    }
  }

  private async evaluateTripCondition(gatewayCode: string): Promise<void> {
    const items = await this.redis.lrange(`circuit:${gatewayCode}:metrics`, 0, 99);
    if (items.length < 20) return; // Warm-up period

    const failureCount = items.filter(v => v === '0').length;
    const failureRate = failureCount / items.length;

    if (failureRate > 0.25) { // 25% failure threshold
      // Trip circuit for 60 seconds
      await this.redis.set(`circuit:${gatewayCode}:state`, 'OPEN', 'EX', 60);
      this.logger.warn(`Circuit OPENED for gateway ${gatewayCode}. Error rate: ${failureRate * 100}%`);
    }
  }
}
```

---

## 4. Alternative Payment Rails (APMs & Crypto)

When cards fail due to cross-border or adult/creator banking restrictions:
1. **Local Instant Bank Rails:**
   - Brazil: Pix
   - EU: iDEAL / Bancontact / SEPA Instant
   - India: UPI
2. **Crypto Stablecoin Rails:**
   - USDT (TRC-20 / Polygon) and USDC.
   - Charge flow: Return `depositAddress`, `amountInCrypto`, `qrCode`, and listen to on-chain webhook/event.
   - State transition: `INITIATED -> PENDING_BLOCKCHAIN_CONFIRMATION -> CAPTURED`.

---

## 5. Verification Checklist
- [ ] Test that soft declines (`05 Do Not Honor`, `Timeout`) trigger instant fallback to secondary acquirer.
- [ ] Test that hard declines (`41 Lost Card`, `Invalid Card`) do NOT cascade.
- [ ] Test that Redis circuit breaker trips when failure rate exceeds 25%, routing subsequent requests directly to fallback.
- [ ] Test volume-split ratio (e.g. 70/30) over 1,000 simulated transactions.
