import { Injectable, Logger, Optional, Inject } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { v4 as uuidv4 } from 'uuid';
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
import { GatewayConfigService } from '../gateways/services/gateway-config.service';
import { PaymentTransactionAggregate } from '../payments/domain/aggregates/payment-transaction.aggregate';
import { CardSummaryVO } from '../payments/domain/value-objects/card-summary.value-object';
import {
  IPaymentTransactionRepository,
  PAYMENT_TRANSACTION_REPOSITORY,
} from '../payments/domain/ports/payment-transaction-repository.port';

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
    private readonly gatewayConfigService?: GatewayConfigService,
    @Optional()
    @Inject(PAYMENT_TRANSACTION_REPOSITORY)
    private readonly txRepository?: IPaymentTransactionRepository,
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

    // DDD Aggregate Root: Encapsulates business invariants, state transitions, and audit records
    const txAggregate = PaymentTransactionAggregate.createInitiated({
      id: uuidv4(),
      tenantId: '00000000-0000-0000-0000-000000000001',
      merchantAccountId: '00000000-0000-0000-0000-000000000002',
      reference: request.transactionReference,
      amount: request.amount,
      currency: request.currency,
      channel: request.channel,
      initialGateway: plan.primaryGatewayCode,
      idempotencyKey: request.idempotencyKey,
      customerEmail: request.customerEmail,
      customerReference: request.customerReference,
      metadata: {
        routingPlan: plan.ruleMatched,
        ...request.metadata,
      },
    });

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

        // Fetch decrypted credentials from PostgreSQL at DB level
        let requestWithCreds = request;
        if (request.merchantAccountCode && this.gatewayConfigService) {
          const dbCredentials = await this.gatewayConfigService.getDecryptedCredentials(
            request.merchantAccountCode,
            currentGateway,
          );
          if (dbCredentials) {
            requestWithCreds = {
              ...request,
              credentials: { ...dbCredentials, ...request.credentials },
            };
          }
        }

        const result = await adapter.sale(requestWithCreds);
        const latencyMs = Date.now() - startTime;

        this.circuitBreaker.recordResult(currentGateway, result.success);

        // Record attempt in Aggregate Root
        txAggregate.recordCascadeAttempt({
          attemptNumber,
          gatewayCode: currentGateway,
          status: result.status,
          rawResponseCode: result.rawResponseCode,
          normalizedErrorCode: result.normalizedErrorCode,
          latencyMs,
        });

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

    // Resolve CardSummaryVO if card details are present
    let cardSummaryVO: CardSummaryVO | undefined;
    if (lastResult?.cardDetails?.last4) {
      try {
        cardSummaryVO = new CardSummaryVO({
          brand: lastResult.cardDetails.brand,
          last4: lastResult.cardDetails.last4,
          expMonth: lastResult.cardDetails.expMonth,
          expYear: lastResult.cardDetails.expYear,
          isDigitalWallet: lastResult.cardDetails.isDigitalWallet,
          walletType: lastResult.cardDetails.walletType,
        });
      } catch {
        // Safe fallback
      }
    }

    // Execute state transition on Aggregate Root
    if (isSuccess) {
      txAggregate.capture({
        gatewayCode: finalGateway,
        gatewayTransactionId: lastResult?.gatewayTransactionId || `gw_${Date.now()}`,
        authorizationCode: (lastResult as any)?.authorizationCode,
        cardSummary: cardSummaryVO,
        metadata: {
          routingPlan: plan.ruleMatched,
          wasCascaded,
        },
      });
    } else {
      txAggregate.decline({
        gatewayCode: finalGateway,
        errorCode: lastResult?.normalizedErrorCode || NormalizedErrorCode.GATEWAY_UNAVAILABLE,
        errorMessage: lastResult?.rawResponseMessage || 'Payment declined',
        isCascadable: lastResult?.isCascadable ?? false,
      });
    }

    // Persist to database via IPaymentTransactionRepository port (DIP) or direct TypeORM repository
    if (this.txRepository) {
      try {
        await this.txRepository.save(txAggregate);
        this.logger.log(
          `💾 [DDD Aggregate Persistence] Transaction & ${auditLog.length} cascade attempts recorded via IPaymentTransactionRepository: ref=${request.transactionReference}`,
        );
      } catch (repoErr) {
        this.logger.error(`Domain repository persistence failed: ${(repoErr as Error).message}`);
      }
    } else if (this.txRepo) {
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

