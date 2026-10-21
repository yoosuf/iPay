---
name: payment-webhook-pipeline
description: >-
  Builds and verifies secure inbound PSP webhook handlers and asynchronous
  BullMQ outbound callback dispatchers. Use when implementing webhook signature
  verification, replay attack mitigation, or event notification queues.
---

# Payment Webhook Pipeline Skill

## Purpose
External payment gateways (Till, Stripe, Payrix) notify our service of asynchronous settlement and payment updates via HTTP webhooks. This skill details the requirements for preserving raw HTTP request bodies, verifying cryptographic signatures, preventing replay attacks, and dispatching outbound client callbacks reliably with BullMQ.

---

## 1. Preserving Raw HTTP Bodies

HMAC verification fails if NestJS or Fastify/Express parses or mutates the incoming JSON body prior to cryptographic verification.

### Raw Body Middleware Configuration
Configure raw body preservation in `main.ts` or a custom NestJS middleware:
```typescript
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import * as express from 'express';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    rawBody: true, // Enables req.rawBody Buffer
  });
  // ...
}
```

---

## 2. Inbound Webhook Verification Flow

```mermaid
sequenceDiagram
    autonumber
    actor PSP as Gateway (Stripe/Till)
    participant WH as WebhooksController
    participant Guard as WebhookSignatureGuard
    participant Service as WebhookService
    participant Queue as BullMQ (OutboundCallbacks)
    participant DB as Postgres

    PSP->>WH: POST /api/v1/webhooks/:gatewayCode (Headers + RawBody)
    WH->>Guard: Validate Signature & Timestamp
    alt Signature Invalid or Timestamp > 5 min old
        Guard-->>PSP: 400 Bad Request / 401 Unauthorized
    else Valid Signature
        Guard->>Service: Handle Ingestion
        Service->>DB: Check Deduplication (gatewayCode, eventId)
        alt Duplicate Event
            Service-->>PSP: 200 OK (Ignored duplicate)
        else Fresh Event
            Service->>DB: Update Transaction State
            Service->>Queue: Enqueue Outbound Notification Job
            Service-->>PSP: 200 OK
        end
    end
```

---

## 3. Provider Signature Verification Implementations

### A. Stripe Webhook Verification
- Header: `stripe-signature` contains `t=timestamp,v1=signature`.
- Check `Math.abs(Date.now() / 1000 - timestamp) < 300` (reject if older than 5 minutes).
- Compute HMAC-SHA256 of `${timestamp}.${rawBody}` using configured `webhookSecret`.

### B. Till Webhook Verification
- Header: `X-Till-Signature` or `Signature`.
- Compute HMAC-SHA256 of `rawBody` using the merchant's configured webhook secret.
- Constant-time comparison: `crypto.timingSafeEqual(computed, received)`.

---

## 4. BullMQ Outbound Callback Dispatcher

When transactions transition to final states (`CAPTURED`, `FAILED`, `REFUNDED`), the service notifies integrated client platforms (e.g. ByondPro ERP, POS):

```typescript
@Processor('outbound-callbacks')
export class OutboundCallbackProcessor extends WorkerHost {
  async process(job: Job<OutboundCallbackPayload>): Promise<void> {
    const { url, payload, secret, attempt } = job.data;
    const signature = crypto.createHmac('sha256', secret).update(JSON.stringify(payload)).digest('hex');

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-OpusPay-Signature': signature,
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new Error(`Callback failed with status ${response.status}`);
    }
  }
}
```

### BullMQ Queue Configuration:
- **Max Retries:** 5 attempts
- **Backoff:** Exponential backoff (`type: 'exponential', delay: 2000`)
- **Dead-Letter Queue (DLQ):** Failed jobs moved to `outbound-callbacks-dead-letter` for operator inspection.
