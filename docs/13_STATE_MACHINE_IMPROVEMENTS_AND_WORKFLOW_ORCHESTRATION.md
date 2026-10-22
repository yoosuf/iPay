# Document 13: State Machine Architecture Improvements & Workflow Orchestration

**Specification Version:** `1.0.0`  
**System Module:** `src/modules/payments/domain/` & `src/modules/workflows/`  
**Related Documents:**
- [`01_ARCHITECTURE_OVERVIEW.md`](file:///Users/yoosuf/Workspace/crewdigital/iPay/docs/01_ARCHITECTURE_OVERVIEW.md) — Hexagonal Domain Boundaries and Event Bus Topology
- [`02_DOMAIN_MODEL_AND_DATABASE_SCHEMA.md`](file:///Users/yoosuf/Workspace/crewdigital/iPay/docs/02_DOMAIN_MODEL_AND_DATABASE_SCHEMA.md) — Transaction Aggregate Invariants and ER Models
- [`03_PAYMENT_GATEWAY_ADAPTER_SPEC.md`](file:///Users/yoosuf/Workspace/crewdigital/iPay/docs/03_PAYMENT_GATEWAY_ADAPTER_SPEC.md) — Gateway Status Normalization
- [`07_GLOBAL_PAYMENT_ORCHESTRATION_AND_SMART_ROUTING.md`](file:///Users/yoosuf/Workspace/crewdigital/iPay/docs/07_GLOBAL_PAYMENT_ORCHESTRATION_AND_SMART_ROUTING.md) — Cascading Execution and Routing Rules
- [`10_DISPUTES_FRAUD_PREVENTION_AND_CHARGEBACKS.md`](file:///Users/yoosuf/Workspace/crewdigital/iPay/docs/10_DISPUTES_FRAUD_PREVENTION_AND_CHARGEBACKS.md) — 3DS2 Challenge Lifecycle and Dispute States

---

## 1. Executive Summary & Evaluation of Current FSM

The core payment engine currently implements a finite state machine defined in [`transaction-state-machine.ts`](file:///Users/yoosuf/Workspace/crewdigital/iPay/src/modules/payments/domain/transaction-state-machine.ts) and enforced inside the [`PaymentTransactionAggregate`](file:///Users/yoosuf/Workspace/crewdigital/iPay/src/modules/payments/domain/aggregates/payment-transaction.aggregate.ts).

### Current Implementation Overview

```typescript
export const ALLOWED_STATE_TRANSITIONS: Readonly<Record<PaymentStatus, readonly PaymentStatus[]>> = {
  INITIATED: ['PENDING', 'AUTHORIZED', 'CAPTURED', 'DECLINED', 'FAILED'],
  PENDING: ['AUTHORIZED', 'CAPTURED', 'DECLINED', 'FAILED'],
  AUTHORIZED: ['CAPTURED', 'VOIDED'],
  CAPTURED: ['PARTIALLY_REFUNDED', 'REFUNDED'],
  PARTIALLY_REFUNDED: ['PARTIALLY_REFUNDED', 'REFUNDED'],
  REFUNDED: [],
  VOIDED: [],
  DECLINED: [],
  FAILED: [],
} as const;
```

### Strengths of Current Design
1. **Explicit Compile-Time & Runtime Guarding:** `assertValidTransition(from, to)` prevents naive illegal transitions (e.g. attempting to void an already captured transaction or refund an uncaptured transaction).
2. **Domain Aggregate Invariant Protection:** State transitions are encapsulated within aggregate methods (`markPending`, `capture`, `decline`, `fail`, `refund`, `void`), preventing raw mutations outside domain boundaries.
3. **Domain Event Attachment:** Transitions record domain events onto an internal array (`_domainEvents`) for post-commit dispatch.

---

## 2. Architectural Gaps & Failure Modes in Production Payment Engines

As payment operations scale to high-volume multi-acquirer cascading, asynchronous payment methods (APMs), 3DS2 friction challenges, dispute representments, and crypto blockchain confirmations, the flat status-lookup model encounters systemic architectural bottlenecks:

```mermaid
graph TD
    subgraph Current Flat Model
        I[INITIATED] --> P[PENDING]
        P --> A[AUTHORIZED]
        P --> C[CAPTURED]
        P --> D[DECLINED]
        P --> F[FAILED]
    end

    subgraph Hidden Complexity Inside PENDING
        P1[3DS2 Step-Up Challenge]
        P2[Smart Routing Gateway Cascade Attempt 1..N]
        P3[Asynchronous Webhook Ingest Delay]
        P4[APM Redirect Customer Completion]
        P5[Crypto Mempool Confirmation Depth]
    end

    P -.->|Obscures Real Operational State| P1
    P -.->|Obscures Real Operational State| P2
    P -.->|Obscures Real Operational State| P3
    P -.->|Obscures Real Operational State| P4
    P -.->|Obscures Real Operational State| P5
```

### Gap 1: Semantic Overloading of `PENDING`
In the current implementation, `PENDING` represents five fundamentally distinct business contexts:
- Awaiting risk analysis / pre-auth fraud scoring.
- Waiting for cardholder interaction during a 3D-Secure 2.2 challenge (`CHALLENGE_REQUIRED`).
- Actively executing a synchronous or asynchronous cascade across multiple acquirers.
- Redirected customer off-site (Klarna, iDEAL, PayPal, Afterpay).
- Awaiting asynchronous blockchain confirmations (USDT/USDC).

Because all these phases collapse into `PENDING`, monitoring alerts cannot distinguish between an external webhook delay, an uncompleted 3DS modal, and a stuck gateway adapter.

### Gap 2: Lack of Event-Driven Transition Contracts
Current transitions are invoked by ad-hoc imperative methods:
```typescript
// Imperative state mutation
tx.capture(gatewayTxId, authCode);
```
In modern enterprise state machines, state changes are modeled as pure transitions driven by strongly typed **Events**:
$$\text{Transition}(S_{current}, E, Ctx) \longrightarrow \langle S_{next}, Ctx_{next}, [\text{SideEffects}] \rangle$$
Without explicit Event objects, auditing *why* a transition occurred (e.g. `PAYMENT_WEBHOOK_RECEIVED` vs. `MANUAL_CAPTURE_REQUESTED` vs. `AUTO_CAPTURE_CRON`) requires parsing unstructured log lines or generic metadata.

### Gap 3: Absence of Guard Conditions & Pure Side-Effect Actions
Currently, aggregate methods interweave business validation logic, internal clock updates, event creation, and array mutations:
- No formal concept of **Guards**: Pure boolean predicates evaluating whether an event is admissible given the current context (e.g. `isRefundAmountWithinRemainingBalance`, `isAuthorizationStillValid`).
- No formal concept of **Entry/Exit Actions**: Declarative side effects triggered deterministically whenever entering or exiting a state (e.g., publish metrics, start step-up challenge timer, release ledger hold).

### Gap 4: Absence of Resilient Long-Running Workflow Orchestration (Durable Sagas)
When a transaction requires multi-step orchestration across external networks (e.g., 3DS challenge timeout $\to$ fallback to cascade gateway $\to$ wait 30 minutes for webhook $\to$ cancel hold), in-process timeouts and BullMQ delays suffer from:
- Race conditions when incoming webhooks arrive while a cascading retry is in progress.
- Node process restarts terminating in-memory timeouts.
- Difficulty in visualizing and inspecting the exact step of a long-running payment flow.

---

## 3. Recommended Architecture: Hierarchical Statecharts (SCXML)

To solve these limitations without disrupting downstream REST contracts, the engine should evolve to a **Hierarchical Statechart** model (UML/SCXML specification).

### Hierarchical Payment Statechart Model

```mermaid
stateDiagram-v2
    [*] --> INITIATED

    state INITIATED {
        [*] --> ValidatingSchema
        ValidatingSchema --> RiskEvaluation : SchemaValid
    }

    INITIATED --> PROCESSING : RISK_APPROVED
    INITIATED --> DECLINED : RISK_REJECTED

    state PROCESSING {
        [*] --> ROUTING

        state ROUTING {
            [*] --> EvaluatingCascades
            EvaluatingCascades --> DispatchingToAcquirer
        }

        state AUTH_CHALLENGE {
            [*] --> Awaiting3DSChallenge
            Awaiting3DSChallenge --> FrictionlessFallback : Timeout
            Awaiting3DSChallenge --> VerificationSuccess : ChallengeCompleted
        }

        ROUTING --> AUTH_CHALLENGE : REQUIRE_3DS
        ROUTING --> AUTHORIZED : AUTH_SUCCESS
        AUTH_CHALLENGE --> AUTHORIZED : VERIFICATION_PASSED
        ROUTING --> CASCADING : ACQUIRER_DECLINED_SOFT
        CASCADING --> ROUTING : RETRY_NEXT_GATEWAY
        CASCADING --> DECLINED : NO_MORE_ROUTES
    }

    PROCESSING --> DECLINED : ACQUIRER_DECLINED_HARD
    PROCESSING --> FAILED : SYSTEM_ERROR

    state SETTLING {
        [*] --> AwaitingSettlementBatch
        AwaitingSettlementBatch --> CAPTURED : SETTLED_ACK
    }

    AUTHORIZED --> SETTLING : CAPTURE_REQUESTED
    AUTHORIZED --> VOIDED : VOID_REQUESTED
    AUTHORIZED --> EXPIRED : AUTH_EXPIRY_TIMEOUT

    state REVERSED {
        [*] --> DISPUTE_OPENED
        DISPUTE_OPENED --> DISPUTE_WON : EVIDENCE_ACCEPTED
        DISPUTE_OPENED --> DISPUTE_LOST : CHARGEBACK_UPHELD
    }

    CAPTURED --> PARTIALLY_REFUNDED : PARTIAL_REFUND_ACK
    PARTIALLY_REFUNDED --> REFUNDED : FINAL_REFUND_ACK
    CAPTURED --> REFUNDED : FULL_REFUND_ACK
    CAPTURED --> REVERSED : CHARGEBACK_RECEIVED
```

### State Hierarchy Definitions

| Top-Level State | Compound Sub-States | Description |
| :--- | :--- | :--- |
| `INITIATED` | `ValidatingSchema`, `RiskEvaluation` | Order created; evaluating anti-fraud rules & Velocity checks. |
| `PROCESSING` | `Routing`, `AuthChallenge`, `Cascading`, `AwaitingRedirect` | In-flight execution across payment network or cardholder. |
| `AUTHORIZED` | `HoldActive`, `ExpiringSoon` | Acquirer funds placed on hold; available for full/partial capture or void. |
| `SETTLING` | `BatchQueued`, `PendingClearing` | Capture initiated; awaiting batch settlement file confirmation. |
| `CAPTURED` | `Settled` | Funds settled into merchant account balance. |
| `REVERSED` | `DisputeOpened`, `EvidenceSubmitted`, `Won`, `Lost` | Chargeback or pre-arbitration cycle in progress. |
| `REFUNDED` | `PartiallyRefunded`, `FullyRefunded` | Merchant or automated reversal of settled funds. |
| `TERMINAL` | `DECLINED`, `FAILED`, `VOIDED`, `EXPIRED` | Non-recoverable end states; no further transactions allowed. |

---

## 4. Pure Function State Machine Pattern

To ensure determinism, testability, and separation of concerns, the payment state machine should be structured as a **Pure Finite State Transition Function**:

$$\text{nextState} = f(\text{currentState}, \text{event}, \text{context})$$

### Formal TypeScript Specification

```typescript
/**
 * src/modules/payments/domain/state-machine/types/payment-state.types.ts
 */

export type TopLevelStatus =
  | 'INITIATED'
  | 'PROCESSING'
  | 'AUTHORIZED'
  | 'CAPTURED'
  | 'DECLINED'
  | 'FAILED'
  | 'VOIDED'
  | 'REFUNDED'
  | 'REVERSED';

export type SubStatus =
  // PROCESSING sub-states
  | 'EVALUATING_RISK'
  | 'ROUTING_PRIMARY'
  | 'CASCADING_FALLBACK'
  | 'AWAITING_3DS_CHALLENGE'
  | 'AWAITING_CUSTOMER_REDIRECT'
  | 'AWAITING_BLOCKCHAIN_CONFIRMATION'
  // SETTLEMENT / POST-AUTH sub-states
  | 'SETTLEMENT_PENDING'
  | 'PARTIALLY_REFUNDED'
  | 'CHARGEBACK_OPEN';

export interface StateMachineContext {
  readonly transactionId: string;
  readonly tenantId: string;
  readonly totalAmount: number;
  readonly capturedAmount: number;
  readonly refundedAmount: number;
  readonly currency: string;
  readonly currentGateway: string;
  readonly cascadeAttempt: number;
  readonly maxCascadeAttempts: number;
  readonly authExpiresAt?: Date;
  readonly idempotencyKey: string;
}

export type PaymentEvent =
  | { type: 'SUBMIT_FOR_ROUTING'; payload: { gatewayCode: string } }
  | { type: 'GATEWAY_CHALLENGE_REQUIRED'; payload: { redirectUrl: string; threeDSSessionId: string } }
  | { type: 'CHALLENGE_COMPLETED'; payload: { cavv: string; eci: string } }
  | { type: 'GATEWAY_AUTH_APPROVED'; payload: { gatewayTxId: string; authCode: string } }
  | { type: 'GATEWAY_DECLINED'; payload: { code: string; reason: string; retryable: boolean } }
  | { type: 'EXECUTE_CASCADE'; payload: { nextGatewayCode: string } }
  | { type: 'CAPTURE_REQUESTED'; payload: { amount: number } }
  | { type: 'CAPTURE_SETTLED'; payload: { settledAmount: number } }
  | { type: 'REFUND_REQUESTED'; payload: { amount: number; reason: string } }
  | { type: 'DISPUTE_NOTIFIED'; payload: { disputeId: string; reason: string } }
  | { type: 'VOID_REQUESTED'; payload: { reason: string } }
  | { type: 'AUTH_EXPIRED' };

export type SideEffectAction =
  | { type: 'PERSIST_CASCADE_ATTEMPT'; attempt: number; gateway: string; reason?: string }
  | { type: 'DISPATCH_DOMAIN_EVENT'; eventName: string; payload: Record<string, unknown> }
  | { type: 'SCHEDULE_AUTH_EXPIRATION_TIMER'; timeoutMs: number }
  | { type: 'DISPATCH_WEBHOOK'; tenantId: string; eventType: string }
  | { type: 'RECORD_LEDGER_ENTRY'; creditAccount: string; debitAccount: string; amount: number };

export interface TransitionResult {
  readonly status: TopLevelStatus;
  readonly subStatus?: SubStatus;
  readonly context: StateMachineContext;
  readonly actions: readonly SideEffectAction[];
}
```

### Transition Definition Matrix

```typescript
/**
 * src/modules/payments/domain/state-machine/payment-state-chart.ts
 */

import {
  TopLevelStatus,
  SubStatus,
  PaymentEvent,
  StateMachineContext,
  TransitionResult,
  SideEffectAction,
} from './types/payment-state.types';

export class PaymentStateChart {
  /**
   * Pure deterministic state transition function.
   * Free of network I/O, database access, or side effects.
   */
  public static transition(
    currentStatus: TopLevelStatus,
    currentSubStatus: SubStatus | undefined,
    event: PaymentEvent,
    ctx: StateMachineContext,
  ): TransitionResult {
    switch (currentStatus) {
      case 'INITIATED':
        return this.handleInitiated(currentSubStatus, event, ctx);

      case 'PROCESSING':
        return this.handleProcessing(currentSubStatus, event, ctx);

      case 'AUTHORIZED':
        return this.handleAuthorized(currentSubStatus, event, ctx);

      case 'CAPTURED':
        return this.handleCaptured(currentSubStatus, event, ctx);

      case 'DECLINED':
      case 'FAILED':
      case 'VOIDED':
      case 'REFUNDED':
        throw new Error(
          `Terminal state violation: Cannot process event '${event.type}' while transaction is in '${currentStatus}'.`,
        );

      default:
        throw new Error(`Unknown state: ${currentStatus}`);
    }
  }

  private static handleInitiated(
    _subStatus: SubStatus | undefined,
    event: PaymentEvent,
    ctx: StateMachineContext,
  ): TransitionResult {
    if (event.type === 'SUBMIT_FOR_ROUTING') {
      return {
        status: 'PROCESSING',
        subStatus: 'ROUTING_PRIMARY',
        context: { ...ctx, currentGateway: event.payload.gatewayCode },
        actions: [
          {
            type: 'DISPATCH_DOMAIN_EVENT',
            eventName: 'TransactionProcessingStarted',
            payload: { transactionId: ctx.transactionId, gateway: event.payload.gatewayCode },
          },
        ],
      };
    }
    throw this.illegalTransition('INITIATED', event.type);
  }

  private static handleProcessing(
    subStatus: SubStatus | undefined,
    event: PaymentEvent,
    ctx: StateMachineContext,
  ): TransitionResult {
    switch (event.type) {
      case 'GATEWAY_CHALLENGE_REQUIRED':
        return {
          status: 'PROCESSING',
          subStatus: 'AWAITING_3DS_CHALLENGE',
          context: ctx,
          actions: [
            {
              type: 'DISPATCH_DOMAIN_EVENT',
              eventName: 'Transaction3DSChallengeStarted',
              payload: { transactionId: ctx.transactionId, redirectUrl: event.payload.redirectUrl },
            },
          ],
        };

      case 'CHALLENGE_COMPLETED':
        return {
          status: 'PROCESSING',
          subStatus: 'ROUTING_PRIMARY',
          context: ctx,
          actions: [
            {
              type: 'DISPATCH_DOMAIN_EVENT',
              eventName: 'Transaction3DSChallengeCompleted',
              payload: { transactionId: ctx.transactionId },
            },
          ],
        };

      case 'GATEWAY_AUTH_APPROVED':
        return {
          status: 'AUTHORIZED',
          subStatus: undefined,
          context: ctx,
          actions: [
            {
              type: 'DISPATCH_DOMAIN_EVENT',
              eventName: 'TransactionAuthorized',
              payload: {
                transactionId: ctx.transactionId,
                gatewayTxId: event.payload.gatewayTxId,
                authCode: event.payload.authCode,
              },
            },
            {
              type: 'SCHEDULE_AUTH_EXPIRATION_TIMER',
              timeoutMs: 7 * 24 * 60 * 60 * 1000, // 7 days standard acquirer auth hold
            },
          ],
        };

      case 'GATEWAY_DECLINED': {
        const canCascade = event.payload.retryable && ctx.cascadeAttempt < ctx.maxCascadeAttempts;

        if (canCascade) {
          return {
            status: 'PROCESSING',
            subStatus: 'CASCADING_FALLBACK',
            context: { ...ctx, cascadeAttempt: ctx.cascadeAttempt + 1 },
            actions: [
              {
                type: 'PERSIST_CASCADE_ATTEMPT',
                attempt: ctx.cascadeAttempt,
                gateway: ctx.currentGateway,
                reason: event.payload.reason,
              },
              {
                type: 'DISPATCH_DOMAIN_EVENT',
                eventName: 'TransactionCascaded',
                payload: { transactionId: ctx.transactionId, attempt: ctx.cascadeAttempt + 1 },
              },
            ],
          };
        }

        return {
          status: 'DECLINED',
          subStatus: undefined,
          context: ctx,
          actions: [
            {
              type: 'DISPATCH_DOMAIN_EVENT',
              eventName: 'TransactionDeclined',
              payload: { transactionId: ctx.transactionId, code: event.payload.code, reason: event.payload.reason },
            },
            {
              type: 'DISPATCH_WEBHOOK',
              tenantId: ctx.tenantId,
              eventType: 'payment.declined',
            },
          ],
        };
      }

      default:
        throw this.illegalTransition(`PROCESSING:${subStatus}`, event.type);
    }
  }

  private static handleAuthorized(
    _subStatus: SubStatus | undefined,
    event: PaymentEvent,
    ctx: StateMachineContext,
  ): TransitionResult {
    switch (event.type) {
      case 'CAPTURE_REQUESTED': {
        if (event.payload.amount > ctx.totalAmount) {
          throw new Error(`Cannot capture ${event.payload.amount} ${ctx.currency}: exceeds authorized amount ${ctx.totalAmount}.`);
        }

        return {
          status: 'CAPTURED',
          subStatus: undefined,
          context: { ...ctx, capturedAmount: event.payload.amount },
          actions: [
            {
              type: 'DISPATCH_DOMAIN_EVENT',
              eventName: 'TransactionCaptured',
              payload: { transactionId: ctx.transactionId, amount: event.payload.amount },
            },
            {
              type: 'RECORD_LEDGER_ENTRY',
              creditAccount: `merchant:${ctx.tenantId}`,
              debitAccount: `acquirer:${ctx.currentGateway}`,
              amount: event.payload.amount,
            },
            {
              type: 'DISPATCH_WEBHOOK',
              tenantId: ctx.tenantId,
              eventType: 'payment.captured',
            },
          ],
        };
      }

      case 'VOID_REQUESTED':
        return {
          status: 'VOIDED',
          subStatus: undefined,
          context: ctx,
          actions: [
            {
              type: 'DISPATCH_DOMAIN_EVENT',
              eventName: 'TransactionVoided',
              payload: { transactionId: ctx.transactionId, reason: event.payload.reason },
            },
            {
              type: 'DISPATCH_WEBHOOK',
              tenantId: ctx.tenantId,
              eventType: 'payment.voided',
            },
          ],
        };

      case 'AUTH_EXPIRED':
        return {
          status: 'VOIDED',
          subStatus: undefined,
          context: ctx,
          actions: [
            {
              type: 'DISPATCH_DOMAIN_EVENT',
              eventName: 'TransactionAuthExpired',
              payload: { transactionId: ctx.transactionId },
            },
          ],
        };

      default:
        throw this.illegalTransition('AUTHORIZED', event.type);
    }
  }

  private static handleCaptured(
    subStatus: SubStatus | undefined,
    event: PaymentEvent,
    ctx: StateMachineContext,
  ): TransitionResult {
    switch (event.type) {
      case 'REFUND_REQUESTED': {
        const remainingRefundable = ctx.capturedAmount - ctx.refundedAmount;
        if (event.payload.amount > remainingRefundable) {
          throw new Error(
            `Refund amount ${event.payload.amount} exceeds remaining refundable balance ${remainingRefundable}.`,
          );
        }

        const newRefundedAmount = ctx.refundedAmount + event.payload.amount;
        const isFullRefund = newRefundedAmount === ctx.capturedAmount;

        return {
          status: isFullRefund ? 'REFUNDED' : 'CAPTURED',
          subStatus: isFullRefund ? undefined : 'PARTIALLY_REFUNDED',
          context: { ...ctx, refundedAmount: newRefundedAmount },
          actions: [
            {
              type: 'DISPATCH_DOMAIN_EVENT',
              eventName: 'TransactionRefunded',
              payload: {
                transactionId: ctx.transactionId,
                amount: event.payload.amount,
                isFull: isFullRefund,
                reason: event.payload.reason,
              },
            },
            {
              type: 'RECORD_LEDGER_ENTRY',
              creditAccount: `acquirer:${ctx.currentGateway}`,
              debitAccount: `merchant:${ctx.tenantId}`,
              amount: event.payload.amount,
            },
            {
              type: 'DISPATCH_WEBHOOK',
              tenantId: ctx.tenantId,
              eventType: isFullRefund ? 'payment.refunded' : 'payment.partially_refunded',
            },
          ],
        };
      }

      case 'DISPUTE_NOTIFIED':
        return {
          status: 'REVERSED',
          subStatus: 'CHARGEBACK_OPEN',
          context: ctx,
          actions: [
            {
              type: 'DISPATCH_DOMAIN_EVENT',
              eventName: 'TransactionDisputed',
              payload: { transactionId: ctx.transactionId, disputeId: event.payload.disputeId },
            },
            {
              type: 'DISPATCH_WEBHOOK',
              tenantId: ctx.tenantId,
              eventType: 'payment.dispute.opened',
            },
          ],
        };

      default:
        throw this.illegalTransition(`CAPTURED:${subStatus}`, event.type);
    }
  }

  private static illegalTransition(currentState: string, eventType: string): Error {
    return new Error(`Illegal state machine transition: cannot accept event '${eventType}' from state '${currentState}'.`);
  }
}
```

---

## 5. Durable Distributed Workflow Orchestration (Temporal / BullMQ Saga)

When orchestrating complex multi-party payment operations (such as 3DS2 challenge fallbacks, async crypto confirmations, and recurring dunning retries), a pure state machine should be coupled with a **Durable Workflow Engine**.

### Architecture: Distributed Saga vs. Event Machine

```mermaid
sequenceDiagram
    autonumber
    participant Client as API Client / POS
    participant AppService as PaymentOrchestratorService
    participant FSM as PaymentStateChart (Domain)
    participant Saga as Durable Payment Saga (Temporal/BullMQ)
    participant PSP as Gateway Adapter
    participant Bus as EventBus / Outbox

    Client->>AppService: POST /v1/payments/charges
    AppService->>FSM: transition(INITIATED, SUBMIT_FOR_ROUTING)
    FSM-->>AppService: nextState: PROCESSING (ROUTING_PRIMARY), [Actions]
    AppService->>Saga: startWorkflow(PaymentExecutionSaga, payload)

    activate Saga
    Saga->>PSP: authorize(chargeRequest)
    alt Soft Decline (Cascadable)
        PSP-->>Saga: GatewayDeclined (Soft)
        Saga->>FSM: transition(PROCESSING, GATEWAY_DECLINED)
        FSM-->>Saga: nextState: PROCESSING (CASCADING_FALLBACK), [Actions]
        Saga->>PSP: authorize(fallbackGateway)
    else 3DS Challenge Required
        PSP-->>Saga: 3DS Challenge (RedirectUrl)
        Saga->>FSM: transition(PROCESSING, GATEWAY_CHALLENGE_REQUIRED)
        FSM-->>Saga: nextState: PROCESSING (AWAITING_3DS_CHALLENGE)
        Saga-->>Client: 202 Accepted { action: "3DS_REDIRECT", url }
        Note over Saga: Await external challenge signal or 15m timeout
    end

    PSP-->>Saga: AuthApproved { gatewayTxId, authCode }
    Saga->>FSM: transition(PROCESSING, GATEWAY_AUTH_APPROVED)
    FSM-->>Saga: nextState: AUTHORIZED, [Actions]
    deactivate Saga

    AppService->>Bus: commitActionsAndEvents(actions)
    AppService-->>Client: 200 OK { status: "AUTHORIZED" }
```

### Implementing Long-Running Sagas in NestJS with BullMQ Pro / Redis
For teams retaining a lightweight Redis/BullMQ footprint without deploying external Temporal clusters, durable step execution is modeled as a repeatable job saga with deterministic checkpoints:

```typescript
/**
 * src/modules/workflows/sagas/payment-orchestration.saga.ts
 */
import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { PaymentStateChart } from '../state-machine/payment-state-chart';
import { PaymentTransactionRepository } from '../../payments/infrastructure/repositories/payment-transaction.repository';

@Injectable()
export class PaymentOrchestrationSaga {
  private readonly logger = new Logger(PaymentOrchestrationSaga.name);

  constructor(
    @InjectQueue('payment-workflows') private readonly workflowQueue: Queue,
    private readonly txRepository: PaymentTransactionRepository,
  ) {}

  /**
   * Schedule durable step timeout (e.g. 15-minute 3DS2 challenge timeout or 7-day auth expiration)
   */
  async scheduleStepTimeout(
    transactionId: string,
    step: '3DS_CHALLENGE_EXPIRY' | 'AUTH_HOLD_EXPIRY',
    delayMs: number,
  ): Promise<void> {
    await this.workflowQueue.add(
      'HANDLE_PAYMENT_TIMEOUT',
      { transactionId, step },
      {
        jobId: `timeout:${transactionId}:${step}`,
        delay: delayMs,
        removeOnComplete: true,
      },
    );
  }

  /**
   * Cancel scheduled timeout when external event arrives ahead of time
   */
  async cancelStepTimeout(transactionId: string, step: string): Promise<void> {
    const job = await this.workflowQueue.getJob(`timeout:${transactionId}:${step}`);
    if (job) {
      await job.remove();
      this.logger.log(`Cancelled timeout job for tx ${transactionId}, step: ${step}`);
    }
  }
}
```

---

## 6. Backward Compatibility & Database Migration Strategy

To adopt this improved state machine without breaking existing database schemas, reporting queries, or external merchant webhooks, the system utilizes a **Two-Tier Status Mapping Pattern**:

### Two-Tier Column Schema

In PostgreSQL, we retain `status` (for backward-compatible coarse tracking) while introducing `sub_status` and a rich JSONB `state_context` column:

```sql
-- Migration: Add sub_status and state_context to payment_transactions
ALTER TABLE payment_transactions
  ADD COLUMN IF NOT EXISTS sub_status VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS state_context JSONB DEFAULT '{}'::jsonb NOT NULL,
  ADD COLUMN IF NOT EXISTS state_version INT DEFAULT 1 NOT NULL;

-- Index for querying in-flight and sub-state transactions
CREATE INDEX idx_transactions_status_sub_status 
  ON payment_transactions(status, sub_status)
  WHERE status IN ('INITIATED', 'PENDING', 'AUTHORIZED');
```

### Aggregate Root Adapter Method

The aggregate root exposes standard coarse getters for all existing services while executing the pure statechart internally:

```typescript
// Inside PaymentTransactionAggregate
public applyEvent(event: PaymentEvent): void {
  const currentCtx: StateMachineContext = {
    transactionId: this._id,
    tenantId: this._tenantId,
    totalAmount: this._money.amount,
    capturedAmount: this._capturedAmount || 0,
    refundedAmount: this._refundedAmount || 0,
    currency: this._money.currency,
    currentGateway: this._gatewayCode,
    cascadeAttempt: this._cascadeAttempts.length,
    maxCascadeAttempts: 3,
    idempotencyKey: this._idempotencyKey || '',
  };

  const result = PaymentStateChart.transition(
    this._status as TopLevelStatus,
    this._subStatus as SubStatus | undefined,
    event,
    currentCtx,
  );

  // Update internal aggregate invariants
  this._status = result.status as PaymentStatus;
  this._subStatus = result.subStatus;
  this._updatedAt = new Date();

  // Enqueue side effects for persistence commit
  for (const action of result.actions) {
    if (action.type === 'DISPATCH_DOMAIN_EVENT') {
      this._domainEvents.push(createDomainEventFromAction(action));
    }
  }
}
```

---

## 7. Migration & Adoption Roadmap

Adoption of the enhanced state machine is structured across four non-breaking phases:

```mermaid
gantt
    title State Machine Evolution Roadmap
    dateFormat  YYYY-MM-DD
    section Phase 1: Pure Functions & Sub-States
    Implement PaymentStateChart Pure Class :p1_1, 2026-11-01, 7d
    Unit Test Matrix (100% Branch Coverage) :p1_2, after p1_1, 5d
    Add sub_status & state_context DB Columns :p1_3, after p1_2, 3d

    section Phase 2: Shadow Aggregate Mode
    Dual-Run Transitions in Staging         :p2_1, 2026-11-16, 10d
    Validate State Parity via Telemetry    :p2_2, after p2_1, 5d

    section Phase 3: Primary Cutover
    Switch Aggregate methods to applyEvent :p3_1, 2026-12-01, 5d
    Expose Sub-Status in REST & Webhooks   :p3_2, after p3_1, 5d

    section Phase 4: Long-Running Workflows
    Implement BullMQ/Temporal Step Sagas   :p4_1, 2026-12-15, 14d
    Deploy Distributed 3DS & Dunning Sagas :p4_2, after p4_1, 7d
```

### Phase 1: Zero-Dependency Pure State Machine (`src/modules/payments/domain/state-machine/`)
- Introduce `PaymentStateChart` with complete TypeScript discriminating unions for `PaymentEvent` and `SideEffectAction`.
- Validate with exhaustive unit tests verifying all 64 valid and invalid state-event pairs.
- Add nullable `sub_status` and `state_context` database columns via TypeORM migration.

### Phase 2: Shadow Mode Verification
- Run `PaymentStateChart.transition()` alongside existing `assertValidTransition()` inside the test suite and staging environments.
- Verify zero divergences between `PaymentStatus` and `TopLevelStatus`.

### Phase 3: Full Cutover & Observability
- Route all aggregate mutator methods (`capture`, `decline`, `markPending`, `refund`) through `this.applyEvent(...)`.
- Expose `sub_status` in OpenAPI / Swagger schemas (`GET /v1/payments/transactions/:id`).
- Add Prometheus gauge metrics:
  - `payment_engine_transactions_by_substatus{substatus="..."}`
  - `payment_engine_state_transitions_total{from="...", to="...", event="..."}`

### Phase 4: Long-Running Workflow Engine
- Implement the `PaymentOrchestrationSaga` using BullMQ job schedulers or Temporal.io worker activities.
- Migrate manual timer polling for 3DS2 challenge completion and async blockchain confirmation depths into durable, fault-tolerant sagas.

---

## 8. Summary of Benefits

| Dimension | Current Implementation | Enhanced Statechart & Workflow Engine |
| :--- | :--- | :--- |
| **State Resolution** | Coarse (9 flat states; `PENDING` is overloaded) | Two-tier Hierarchical (9 macro states + 12 precise sub-states) |
| **Transition Style** | Imperative method invocation (`tx.capture(...)`) | Pure event-driven mathematical transition `(S, E, Ctx) => [S', Actions]` |
| **Side Effects** | In-line mutations and manual event array appends | Explicit declarative `SideEffectAction[]` returned by the machine |
| **Concurrency & Replay** | Optimistic locking on row | Versioned `state_context` with deterministic event audit replay |
| **Long-Running Flows** | In-memory loops or raw cron polling | Durable distributed sagas with persistent step timers |
| **Observability** | Generic status counters | Granular sub-state latency gauges & transition metrics |
