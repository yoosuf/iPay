import {
  Injectable,
  NotFoundException,
  BadRequestException,
  UnprocessableEntityException,
  Logger,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PaymentTransactionEntity } from '../../../database/entities/payment-transaction.entity';
import { RefundTransactionEntity } from '../../../database/entities/refund-transaction.entity';
import { PaymentGatewayFactory } from '../../gateways/factory/payment-gateway.factory';
import { RedisService } from '../../../common/redis/redis.service';
import {
  CreateRefundDto,
  RefundResponseDto,
  VoidAuthorizationDto,
} from '../dto/refund.dto';
import { PaymentStatus } from '../../gateways/interfaces/payment-gateway-adapter.interface';
import { assertValidTransition } from '../domain/transaction-state-machine';
import {
  TransactionRefundedDomainEvent,
  TransactionVoidedDomainEvent,
} from '../domain/events/payment-domain-events';

@Injectable()
export class RefundsService {
  private readonly logger = new Logger(RefundsService.name);

  constructor(
    @InjectRepository(PaymentTransactionEntity)
    private readonly txRepo: Repository<PaymentTransactionEntity>,
    @InjectRepository(RefundTransactionEntity)
    private readonly refundRepo: Repository<RefundTransactionEntity>,
    private readonly gatewayFactory: PaymentGatewayFactory,
    @Optional() private readonly redis?: RedisService,
    @Optional() private readonly eventEmitter?: EventEmitter2,
  ) {}

  async processRefund(
    dto: CreateRefundDto,
    idempotencyKey?: string,
  ): Promise<RefundResponseDto> {
    const tx = await this.txRepo.findOne({
      where: { transactionReference: dto.transactionReference },
    });

    if (!tx) {
      throw new NotFoundException(`Transaction '${dto.transactionReference}' not found`);
    }

    if (tx.status !== 'CAPTURED' && tx.status !== 'PARTIALLY_REFUNDED') {
      throw new BadRequestException(
        `Cannot refund transaction in '${tx.status}' state. Only CAPTURED or PARTIALLY_REFUNDED transactions can be refunded.`,
      );
    }

    // Distributed Concurrency Lock to prevent concurrent double-refund race conditions
    const lockKey = `refund:tx:${tx.id}`;
    let lockToken: string | null = null;
    if (this.redis) {
      lockToken = await this.redis.acquireLock(lockKey, 10);
      if (!lockToken) {
        throw new BadRequestException('A concurrent refund is already in progress for this transaction. Please retry in a few seconds.');
      }
    }

    try {
      // Calculate total existing refunds
      const existingRefunds = await this.refundRepo.find({
        where: { paymentTransactionId: tx.id, status: 'SUCCESS' },
      });

      const totalRefundedSoFar = existingRefunds.reduce(
        (sum, r) => sum + Number(r.amount),
        0,
      );

      const txAmount = Number(tx.amount);
      const remainingBalance = Math.round((txAmount - totalRefundedSoFar) * 100) / 100;

      // Determine requested refund amount (default to full remaining balance if omitted)
      const requestedRefund = dto.amount !== undefined ? dto.amount : remainingBalance;

      if (requestedRefund <= 0) {
        throw new BadRequestException(`Refund amount must be greater than zero`);
      }

      // Over-refund check
      if (requestedRefund > remainingBalance) {
        throw new UnprocessableEntityException(
          `Over-refund prevented: requested refund amount (${requestedRefund} ${tx.currency}) exceeds remaining refundable balance (${remainingBalance} ${tx.currency}).`,
        );
      }

      // Execute refund through original acquirer adapter
      const adapter = this.gatewayFactory.getAdapter(tx.gatewayCode);
      const refundResult = await adapter.refund({
        originalGatewayTransactionId: tx.gatewayTransactionId || tx.transactionReference,
        transactionReference: tx.transactionReference,
        refundReference: dto.refundReference,
        amount: requestedRefund,
        currency: tx.currency,
        reason: dto.reason,
      });

      if (!refundResult.success) {
        throw new UnprocessableEntityException(
          `Acquirer declined refund: ${refundResult.normalizedErrorMessage || 'Acquirer refund rejected'}`,
        );
      }

      const newRemainingBalance = Math.max(
        0,
        Math.round((remainingBalance - requestedRefund) * 100) / 100,
      );

      const isFull = newRemainingBalance === 0;
      const newStatus: PaymentStatus = isFull ? 'REFUNDED' : 'PARTIALLY_REFUNDED';

      assertValidTransition(tx.status as PaymentStatus, newStatus);
      tx.status = newStatus;
      await this.txRepo.save(tx);

      const refundRecord = this.refundRepo.create({
        tenantId: tx.tenantId,
        merchantAccountId: tx.merchantAccountId,
        paymentTransactionId: tx.id,
        refundReference: dto.refundReference,
        idempotencyKey,
        amount: requestedRefund,
        currency: tx.currency,
        gatewayRefundId: refundResult.gatewayRefundId,
        status: 'SUCCESS',
        reason: dto.reason,
        metadata: dto.metadata || {},
      });

      const savedRefund = await this.refundRepo.save(refundRecord);
      this.logger.log(`💸 [Refund Processed] ${dto.refundReference}: ${requestedRefund} ${tx.currency} (New status: ${newStatus}, Remaining: ${newRemainingBalance})`);

      if (this.eventEmitter) {
        this.eventEmitter.emit(
          TransactionRefundedDomainEvent.EVENT_NAME,
          new TransactionRefundedDomainEvent(
            tx.id,
            tx.tenantId,
            tx.merchantAccountId,
            tx.transactionReference,
            dto.refundReference,
            requestedRefund,
            tx.currency,
            newStatus,
            newRemainingBalance,
            refundResult.gatewayRefundId,
          ),
        );
      }

      return {
        refundReference: savedRefund.refundReference,
        transactionReference: tx.transactionReference,
        amount: Number(savedRefund.amount),
        currency: savedRefund.currency,
        status: savedRefund.status,
        gatewayRefundId: savedRefund.gatewayRefundId,
        newTransactionStatus: newStatus,
        remainingRefundableBalance: newRemainingBalance,
        createdAt: savedRefund.createdAt,
      };
    } finally {
      if (this.redis && lockToken) {
        await this.redis.releaseLock(lockKey, lockToken);
      }
    }
  }

  async getRefund(refundReference: string): Promise<RefundResponseDto> {
    const refund = await this.refundRepo.findOne({
      where: { refundReference },
      relations: ['paymentTransaction'],
    });

    if (!refund) {
      throw new NotFoundException(`Refund '${refundReference}' not found`);
    }

    const tx = refund.paymentTransaction;
    const allSuccessfulRefunds = await this.refundRepo.find({
      where: { paymentTransactionId: tx.id, status: 'SUCCESS' },
    });
    const totalRefunded = allSuccessfulRefunds.reduce((acc, r) => acc + Number(r.amount), 0);
    const remaining = Math.max(0, Math.round((Number(tx.amount) - totalRefunded) * 100) / 100);

    return {
      refundReference: refund.refundReference,
      transactionReference: tx.transactionReference,
      amount: Number(refund.amount),
      currency: refund.currency,
      status: refund.status,
      gatewayRefundId: refund.gatewayRefundId,
      newTransactionStatus: tx.status as PaymentStatus,
      remainingRefundableBalance: remaining,
      createdAt: refund.createdAt,
    };
  }

  async voidAuthorization(
    dto: VoidAuthorizationDto,
    idempotencyKey?: string,
  ): Promise<{ success: boolean; message: string }> {
    const tx = await this.txRepo.findOne({
      where: { transactionReference: dto.transactionReference },
    });

    if (!tx) {
      throw new NotFoundException(`Transaction '${dto.transactionReference}' not found`);
    }

    if (tx.status !== 'AUTHORIZED') {
      throw new BadRequestException(
        `Cannot void transaction in '${tx.status}' state. Only pre-authorized transactions (AUTHORIZED) can be voided.`,
      );
    }

    assertValidTransition('AUTHORIZED', 'VOIDED');
    tx.status = 'VOIDED';
    await this.txRepo.save(tx);

    this.logger.log(`🚫 [Authorization Voided] ${dto.transactionReference}`);

    if (this.eventEmitter) {
      this.eventEmitter.emit(
        TransactionVoidedDomainEvent.EVENT_NAME,
        new TransactionVoidedDomainEvent(
          tx.id,
          tx.tenantId,
          tx.merchantAccountId,
          tx.transactionReference,
          dto.reason,
        ),
      );
    }

    return {
      success: true,
      message: `Transaction ${dto.transactionReference} authorization successfully voided`,
    };
  }
}
