# 12 — Production Rollout & Operations Runbook

This runbook outlines the operational procedures, architecture topology, zero-downtime deployment strategy, observability metrics, and emergency incident procedures for deploying **HS Payment Services** (`hs_payment_engine`) into live production.

---

## 1. Production Architecture Topology

```mermaid
flowchart TD
    subgraph Edge["Edge & Ingress Tier (Cloudflare / AWS CloudFront)"]
        WAF["Web Application Firewall (DDoS & TLS 1.3 Termination)"]
        DNS["Geo-DNS Routing"]
    end

    subgraph K8s["Kubernetes Production Cluster (EKS / GKE / AKS)"]
        Ingress["Nginx Ingress Controller (Rate Limit: 200 rps)"]
        
        subgraph Pods["Payment Engine Pods (3 to 20 Replicas - HPA)"]
            Pod1["hs-payment-engine-1<br/>(Non-root user: node)"]
            Pod2["hs-payment-engine-2<br/>(Non-root user: node)"]
            Pod3["hs-payment-engine-3<br/>(Non-root user: node)"]
        end
        
        PDB["PodDisruptionBudget (minAvailable: 2)"]
    end

    subgraph DataTier["Managed High-Availability Data Tier"]
        DB_PRIMARY[("PostgreSQL 16 Primary (Multi-AZ Multi-Core)<br/>Connection Pool: 50")]
        DB_REPLICA[("PostgreSQL 16 Standby Replica (Auto-Failover)")]
        REDIS[("Redis 7 Cluster / ElastiCache<br/>(Redlock Mutex, Idempotency, Circuit Breakers)")]
    end

    subgraph ExternalPSPs["External Payment Acquirers"]
        Stripe["Stripe"]
        Checkout["Checkout.com"]
        CCBill["CCBill (Creator/High-Risk)"]
        Nuvei["Nuvei"]
        Pix["Pix Instant Rail"]
        Crypto["Crypto USDT/USDC Rail"]
    end

    DNS --> WAF --> Ingress
    Ingress --> Pods
    Pods <--> REDIS
    Pods <--> DB_PRIMARY
    DB_PRIMARY -.->|Replication| DB_REPLICA
    Pods --> ExternalPSPs
```

---

## 2. Pre-Rollout Phase (Secrets & Infrastructure Provisioning)

### A. Production Credentials Checklist
Store these secrets in AWS Secrets Manager, GCP Secret Manager, or HashiCorp Vault. **Never check production keys into source control.**

| Secret Key | Example / Format | Purpose |
| :--- | :--- | :--- |
| `DB_PASSWORD` | `64-char random hex string` | PostgreSQL master password |
| `REDIS_PASSWORD` | `64-char random hex string` | Redis cluster auth password |
| `ENCRYPTION_MASTER_KEY` | `32-byte hex (64 chars)` | AES-256-GCM encryption key for tenant gateway credentials |
| `STRIPE_API_KEY` | `sk_live_...` | Production Stripe secret key |
| `STRIPE_WEBHOOK_SECRET` | `whsec_...` | Raw HMAC signature verification |
| `CHECKOUT_SECRET_KEY` | `sk_live_...` | Production Checkout.com API secret |
| `CCBILL_CLIENT_ACCOUNT` | `95xxxx` | CCBill merchant client account |
| `CCBILL_SUB_ACCOUNT` | `0001` | CCBill merchant sub-account |
| `CCBILL_DATA_LINK_PASS` | `SecurePassword` | DataLink capture & refund API credentials |
| `NUVEI_MERCHANT_ID` | `1234567890` | Nuvei merchant identifier |
| `NUVEI_MERCHANT_SECRET` | `Hexadecimal string` | Nuvei checksum hashing secret |

### B. Managed Database Configuration
- **PostgreSQL 16 Engine:**
  - Allocate a minimum of 4 vCPUs and 16 GB RAM for production traffic.
  - Enable Multi-AZ deployment with automated daily snapshots and 7-day Point-In-Time-Recovery (PITR).
  - Set `max_connections = 300` in the parameter group.
  - Set application connection pool variables:
    ```bash
    DB_POOL_MAX=50
    DB_POOL_MIN=10
    ```

### C. Managed Redis 7 Configuration
- Deploy Redis with Multi-AZ replication (1 Primary, 1+ Replicas).
- Enable `appendonly yes` and append-fsync `everysec` for durability.
- Enable in-transit encryption (TLS) and auth token.

---

## 3. Rollout Phase (Zero-Downtime Deployment)

### Step 1: Run Automated Pre-Flight Check
Run the pre-flight check script on the deployment runner:
```bash
bash scripts/production-rollout-check.sh
```
Ensure all runtime, compilation, test, and container checks pass with `0` failures.

### Step 2: Apply Kubernetes Configurations & Secrets
```bash
# 1. Ensure namespace exists
kubectl create namespace payments --dry-run=client -o yaml | kubectl apply -f -

# 2. Apply ConfigMap and production Secrets
kubectl apply -f k8s/configmap.yaml -n payments

# 3. Apply High-Availability Pod Disruption Budget
kubectl apply -f k8s/pdb.yaml -n payments
```

### Step 3: Trigger Rolling Update Deployment
```bash
# Apply deployment manifest (initiates rolling update: maxSurge=1, maxUnavailable=0)
kubectl apply -f k8s/deployment.yaml -n payments

# Apply Ingress controller
kubectl apply -f k8s/ingress.yaml -n payments

# Monitor rolling update progression
kubectl rollout status deployment/hs-payment-engine -n payments --timeout=120s
```

---

## 4. Post-Rollout Operational Verification (Smoke Tests)

### A. Health & Probes Check
```bash
# 1. Liveness check
curl -f https://api.payments.platform.com/health/live

# 2. Readiness check (verifies live DB & Redis ping)
curl -f https://api.payments.platform.com/health/ready
```

### B. End-to-End Test Charge
```bash
IDEMP_KEY=$(uuidgen)

curl -X POST https://api.payments.platform.com/api/v1/payments/charges \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $IDEMP_KEY" \
  -d '{
    "merchantAccountCode": "MA_GLOBAL_01",
    "transactionReference": "TX-PROD-VERIFY-01",
    "amount": 10.00,
    "currency": "USD",
    "channel": "WEB_PAY",
    "cardDetails": { "bin": "424242", "last4": "4242" },
    "customerEmail": "ops-test@platform.com"
  }'
```

### C. Idempotency & Concurrency Verification
Resend the exact command above with the identical `Idempotency-Key`.
- Response must return `< 5ms`.
- Header `X-Idempotency-Replay: true` must be present.
- Acquirers must not be hit twice.

---

## 5. Observability, Metrics & Alert Thresholds

### Prometheus Metrics Exposition (`GET /metrics`)
The microservice exposes production metrics in standard Prometheus exposition format (`Content-Type: text/plain; version=0.0.4; charset=utf-8`):

```text
# Transactions Counter
hs_payment_transactions_total{status="CAPTURED",currency="USD",gateway="STRIPE"} 1420
hs_payment_transactions_total{status="DECLINED",currency="USD",gateway="CHECKOUT"} 34

# Total Volume (Gross Revenue)
hs_payment_volume_total{currency="USD",gateway="STRIPE"} 142000.50

# Cascading Fallback Attempts
hs_cascade_attempts_total{rule="RULE_EUROPE_DOMESTIC",final_gateway="CHECKOUT",attempts="2"} 18

# Decline Categorization
hs_declines_total{gateway="CHECKOUT",error_code="do_not_honor",decline_type="SOFT"} 12

# Refund Volume
hs_refunds_total{currency="USD",status="COMPLETED"} 3200.00

# Subscriptions Gauge
hs_active_subscriptions 412
```

### Key Golden Signals & Alerts

| Metric Name | Threshold | Severity | Recommended Action |
| :--- | :--- | :--- | :--- |
| **Gateway Error Rate** | `decline_rate > 20% over 5m` | **Critical** | Check PSP status page; verify circuit breaker tripped to secondary acquirer. |
| **Circuit Breaker State** | `circuit_state == OPEN` | **Warning** | Automatic failover active. Monitor half-open recovery probes. |
| **Idempotency Collisions** | `> 50 / minute` | **Warning** | Investigate client-side duplicate retry loops. |
| **HTTP 5xx Rate** | `> 1% of total requests` | **Critical** | Inspect application logs via Datadog / Loki for unhandled exceptions. |
| **Database Pool Usage** | `active_connections / pool_max > 85%` | **High** | Scale up `DB_POOL_MAX` or add read-replicas. |
| **P99 API Latency** | `> 3000ms over 3m` | **High** | Check external acquirer latency; adjust timeout limits. |

---

## 6. Incident Management & Emergency Procedures

### Scenario A: Primary Acquirer Outage (e.g., Stripe is down globally)
The engine's **`CircuitBreakerService`** will automatically trip after 5 consecutive failures / 25% error rate and divert 100% of traffic to secondary acquirers (Checkout.com, Nuvei, CCBill).

To manually force-trip an acquirer without code deployment:
```bash
# Using redis-cli, set the circuit breaker state to OPEN for 1 hour
docker exec hs_payment_redis redis-cli -a "$REDIS_PASSWORD" \
  SET "circuit:STRIPE" '{"state":"OPEN","openedAt":'$(( $(date +%s) * 1000 ))'}' EX 3600
```

### Scenario B: Emergency Deployment Rollback
If a newly deployed image exhibits unforeseen regressions:
```bash
# Revert to the previous healthy deployment revision in 0 downtime
kubectl rollout undo deployment/hs-payment-engine -n payments

# Verify rollback status
kubectl rollout status deployment/hs-payment-engine -n payments
```

### Scenario C: High Load / Flash Sale Auto-Scaling
If a high-profile creator or event generates sudden traffic spikes:
```bash
# Temporarily scale up minimum replicas from 3 to 10
kubectl scale deployment/hs-payment-engine --replicas=10 -n payments
```
The **HorizontalPodAutoscaler (HPA)** will continue managing dynamic scale-up to 20 replicas based on CPU (70%) and Memory (75%) utilization.
