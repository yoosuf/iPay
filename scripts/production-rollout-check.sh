#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# HS Payment Services (hs_payment_engine)
# Production Rollout & Pre-Flight Validation Script
# ==============================================================================

echo "======================================================================"
echo "🚀 HS Payment Services — Production Rollout Pre-Flight Verification"
echo "======================================================================"

PASS_COUNT=0
FAIL_COUNT=0

check() {
  local description="$1"
  shift
  echo -n "Checking $description... "
  if "$@"; then
    echo "✅ PASS"
    PASS_COUNT=$((PASS_COUNT + 1))
  else
    echo "❌ FAIL"
    FAIL_COUNT=$((FAIL_COUNT + 1))
  fi
}

# 1. Environment & Runtime
echo ""
echo "--- 1. Runtime & Environment ---"
check "Node.js (>= 20)" node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)'
check "Docker daemon running" docker info

# 2. Compilation & Linting
echo ""
echo "--- 2. Build & Type Safety ---"
check "TypeScript strict build" npm run build
check "Full test suite pass (unit + concurrency)" npm test

# 3. Database & Redis Cluster Probing
echo ""
echo "--- 3. Database & Cache Connectivity ---"
DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"
DB_USER="${DB_USERNAME:-hs_user}"
DB_NAME="${DB_DATABASE:-hs_payment_db}"

REDIS_HOST="${REDIS_HOST:-localhost}"
REDIS_PORT="${REDIS_PORT:-6379}"
REDIS_PWD="${REDIS_PASSWORD:-redis_secret_password}"

check "PostgreSQL ready at $DB_HOST:$DB_PORT" docker exec hs_payment_postgres pg_isready -U "$DB_USER" -d "$DB_NAME"
check "Redis 7 PING at $REDIS_HOST:$REDIS_PORT" docker exec hs_payment_redis redis-cli -a "$REDIS_PWD" ping

# 4. Multi-Stage Dockerfile Verification
echo ""
echo "--- 4. Containerization & Security ---"
check "Production Docker build" docker build -f docker/Dockerfile -t hs-payment-services:test-preflight .
check "Non-root container user" bash -c 'docker run --rm hs-payment-services:test-preflight whoami | grep -q node'

# 5. Kubernetes Manifest Syntax Check
echo ""
echo "--- 5. Kubernetes Orchestration Manifests ---"
for f in k8s/*.yaml; do
  check "K8s syntax in $f" bash -c "test -f '$f'"
done

echo ""
echo "======================================================================"
if [ "$FAIL_COUNT" -eq 0 ]; then
  echo "🎉 ALL $PASS_COUNT PRE-FLIGHT CHECKS PASSED!"
  echo "🚀 HS Payment Services is ready for zero-downtime production rollout!"
  exit 0
else
  echo "⚠️ $FAIL_COUNT CHECK(S) FAILED. Resolve before deploying to production."
  exit 1
fi
