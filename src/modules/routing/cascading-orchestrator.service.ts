import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SmartRoutingService } from './smart-routing.service';
import { CircuitBreakerService } from './circuit-breaker.service';
import { PaymentGatewayFactory } from '../gateways/factory/payment-gateway.factory';
import {
  GatewaySaleRequest,
  GatewayPaymentResult,
  PaymentStatus,
  GatewayCode,
  CurrencyCode,
  NormalizedErrorCode,
  CardSummary,
  DepositDetails,
} from '../gateways/interfaces/payment-gateway-adapter.interface';
import { PaymentTransactionEntity } from '../../database/entities/payment-transaction.entity';
import { CascadeAttemptEntity } from '../../database/entities/cascade-attempt.entity';
import { PaymentCapturedEvent, PaymentDeclinedEvent } from '../../common/events/domain-events';
import { assertValidTransition } from '../payments/domain/transaction-state-machine';

export interface CascadeAuditRecord {
  attemptNumber: number;
  gatewayCode: GatewayCode;
  status: PaymentStatus | 'ERROR';
  rawResponseCode?: string;
  normalizedErrorCode?: NormalizedErrorCode | string;
  latencyMs: number;
}

export interface OrchestratedPaymentResponse {
  success: boolean;
  status: PaymentStatus;
  transactionReference: string;
  gatewayTransactionId?: string;
  authorizationCode?: string;
  amount: number;
  currency: CurrencyCode;
  cardSummary?: CardSummary;
  depositDetails?: DepositDetails;
  routingSummary: {
    initialGateway: GatewayCode;
    finalGateway: GatewayCode;
    cascaded: boolean;
    cascadeAttemptsCount: number;
    ruleMatched: string;
    auditLog: CascadeAuditRecord[];
    message?: string;
  };
}

@Injectable()
export class CascadingOrchestratorService {
  private readonly logger = new Logger(CascadingOrchestratorService.name);

  constructor(
    private readonly smartRouting: SmartRoutingService,
    private readonly gatewayFactory: PaymentGatewayFactory,
    private readonly circuitBreaker: CircuitBreakerService,
    @Optional()
    @InjectRepository(PaymentTransactionEntity)
    private readonly txRepo?: Repository<PaymentTransactionEntity>,
    @Optional()
    @InjectRepository(CascadeAttemptEntity)
    private readonly cascadeRepo?: Repository<CascadeAttemptEntity>,
    @Optional()
    private readonly eventEmitter?: EventEmitter2,
  ) {}

  async executeCharge(request: GatewaySaleRequest): Promise<OrchestratedPaymentResponse> {
    const plan = this.smartRouting.resolveRoutingPlan(request);
    const chain = [plan.primaryGatewayCode, ...plan.fallbackChain];

    const auditLog: CascadeAuditRecord[] = [];
    let lastResult: GatewayPaymentResult | null = null;
    let successfulGateway = plan.primaryGatewayCode;

    for (let i = 0; i < chain.length; i++) {
      const currentGateway = chain[i];
      const attemptNumber = i + 1;
      const startTime = Date.now();

      this.logger.log(`[Cascade Attempt #${attemptNumber}] Trying gateway: ${currentGateway} for ref=${request.transactionReference}`);

      try {
        const adapter = this.gatewayFactory.getAdapter(currentGateway);
        const result = await adapter.sale(request);
        const latencyMs = Date.now() - startTime;

        this.circuitBreaker.recordResult(currentGateway, result.success);

        auditLog.push({
          attemptNumber,
          gatewayCode: currentGateway,
          status: result.status,
          rawResponseCode: result.rawResponseCode,
          normalizedErrorCode: result.normalizedErrorCode,
          latencyMs,
        });

        lastResult = result;

        if (result.success && result.status === 'CAPTURED') {
          successfulGateway = currentGateway;
          this.logger.log(`✅ [Cascade Success] Captured via ${currentGateway} on attempt #${attemptNumber}`);
          break;
        }

        // Check if soft decline allows cascading to next acquirer
        const hasFallback = i < chain.length - 1;
        if (result.isCascadable && hasFallback) {
          this.logger.warn(`⚠️ [Cascade Trigger] ${currentGateway} soft-declined (${result.rawResponseMessage}). Auto-cascading to ${chain[i + 1]}...`);
          continue; // Try next acquirer in chain!
        } else {
          this.logger.warn(`🛑 [Cascade Terminated] ${currentGateway} returned terminal/hard result: ${result.normalizedErrorCode}`);
          break; // Stop cascading on hard decline
        }
      } catch (err) {
        const latencyMs = Date.now() - startTime;
        this.circuitBreaker.recordResult(currentGateway, false);
        this.logger.error(`❌ Gateway ${currentGateway} threw exception: ${(err as Error).message}`);

        auditLog.push({
          attemptNumber,
          gatewayCode: currentGateway,
          status: 'FAILED',
          normalizedErrorCode: NormalizedErrorCode.GATEWAY_UNAVAILABLE,
          latencyMs,
        });

        if (i < chain.length - 1) {
          continue; // Failover to next acquirer
        }
      }
    }

    const isSuccess = lastResult?.success ?? false;
    const finalGateway = successfulGateway;
    const wasCascaded = auditLog.length > 1 && isSuccess;
    const finalStatus: PaymentStatus = isSuccess
      ? 'CAPTURED'
      : (lastResult?.status as PaymentStatus) || 'DECLINED';

    // Validate that initial state transition is legal according to FSM rules
    assertValidTransition('INITIATED', finalStatus);

    // Persist to PostgreSQL if database repository is available
    if (this.txRepo) {
      try {
        const txRecord = this.txRepo.create({
          tenantId: '00000000-0000-0000-0000-000000000001',
          merchantAccountId: '00000000-0000-0000-0000-000000000002',
          transactionReference: request.transactionReference,
          idempotencyKey: request.idempotencyKey,
          amount: request.amount,
          currency: request.currency,
          channel: request.channel,
          gatewayCode: finalGateway,
          gatewayTransactionId: lastResult?.gatewayTransactionId,
          status: finalStatus,
          customerEmail: request.customerEmail,
          customerReference: request.customerReference,
          errorCode: lastResult?.normalizedErrorCode,
          errorMessage: lastResult?.rawResponseMessage,
          metadata: {
            routingPlan: plan.ruleMatched,
            wasCascaded,
            cardSummary: lastResult?.cardDetails,
          },
        });

        const savedTx = await this.txRepo.save(txRecord);

        if (this.cascadeRepo && auditLog.length > 0) {
          const attempts = auditLog.map((audit) =>
            this.cascadeRepo!.create({
              paymentTransactionId: savedTx.id,
              attemptNumber: audit.attemptNumber,
              gatewayCode: audit.gatewayCode,
              status: audit.status,
              rawResponseCode: audit.rawResponseCode,
              normalizedErrorCode: audit.normalizedErrorCode,
              latencyMs: audit.latencyMs,
            }),
          );
          await this.cascadeRepo.save(attempts);
        }
        this.logger.log(
          `💾 [Persistence] Transaction & ${auditLog.length} cascade attempts recorded to PostgreSQL: ref=${request.transactionReference}`,
        );
      } catch (dbErr) {
        this.logger.error(`Database persistence failed: ${(dbErr as Error).message}`);
      }
    }

    // Emit Domain Events across Modular Monolith bounded contexts
    if (this.eventEmitter) {
      if (isSuccess) {
        this.eventEmitter.emit(
          PaymentCapturedEvent.EVENT_NAME,
          new PaymentCapturedEvent(
            '00000000-0000-0000-0000-000000000001',
            request.merchantAccountCode || 'MA_GLOBAL_01',
            request.transactionReference,
            request.amount,
            request.currency,
            finalGateway,
            lastResult?.gatewayTransactionId || '',
            request.channel,
            request.customerEmail,
            {
              ...request.metadata,
              merchantAccountCode: request.merchantAccountCode || 'MA_GLOBAL_01',
              wasCascaded,
              finalGateway,
            },
          ),
        );
      } else {
        this.eventEmitter.emit(
          PaymentDeclinedEvent.EVENT_NAME,
          new PaymentDeclinedEvent(
            '00000000-0000-0000-0000-000000000001',
            request.merchantAccountCode || 'MA_GLOBAL_01',
            request.transactionReference,
            request.amount,
            request.currency,
            plan.primaryGatewayCode,
            auditLog.length,
            lastResult?.normalizedErrorCode,
            lastResult?.rawResponseMessage,
          ),
        );
      }
    }

    return {
      success: isSuccess,
      status: (lastResult?.status as PaymentStatus) || (isSuccess ? 'CAPTURED' : 'FAILED'),
      transactionReference: request.transactionReference,
      gatewayTransactionId: lastResult?.gatewayTransactionId,
      authorizationCode: lastResult?.gatewayAuthCode,
      amount: request.amount,
      currency: request.currency,
      cardSummary: lastResult?.cardDetails,
      depositDetails: lastResult?.depositDetails,
      routingSummary: {
        initialGateway: plan.primaryGatewayCode,
        finalGateway,
        cascaded: wasCascaded,
        cascadeAttemptsCount: auditLog.length,
        ruleMatched: plan.ruleMatched,
        auditLog,
        message: wasCascaded
          ? `Initial acquirer (${plan.primaryGatewayCode}) soft-declined; successfully captured via secondary acquirer (${finalGateway}) without blocking customer.`
          : undefined,
      },
    };
  }
}

