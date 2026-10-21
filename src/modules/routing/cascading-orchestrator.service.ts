import { Injectable, Logger } from '@nestjs/common';
import { SmartRoutingService } from './smart-routing.service';
import { CircuitBreakerService } from './circuit-breaker.service';
import { PaymentGatewayFactory } from '../gateways/factory/payment-gateway.factory';
import {
  GatewaySaleRequest,
  GatewayPaymentResult,
} from '../gateways/interfaces/payment-gateway-adapter.interface';

export interface CascadeAuditRecord {
  attemptNumber: number;
  gatewayCode: string;
  status: string;
  rawResponseCode?: string;
  normalizedErrorCode?: string;
  latencyMs: number;
}

export interface OrchestratedPaymentResponse {
  success: boolean;
  status: string;
  transactionReference: string;
  gatewayTransactionId?: string;
  authorizationCode?: string;
  amount: number;
  currency: string;
  cardSummary?: {
    brand: string;
    last4: string;
  };
  depositDetails?: {
    addressOrPixKey?: string;
    qrCodeUrl?: string;
    expiresAt?: Date;
  };
  routingSummary: {
    initialGateway: string;
    finalGateway: string;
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
          status: 'ERROR',
          normalizedErrorCode: 'GATEWAY_UNAVAILABLE',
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

    return {
      success: isSuccess,
      status: lastResult?.status || 'FAILED',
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
