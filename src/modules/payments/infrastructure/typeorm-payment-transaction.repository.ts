import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  IPaymentTransactionRepository,
} from '../domain/ports/payment-transaction-repository.port';
import { PaymentTransactionAggregate } from '../domain/aggregates/payment-transaction.aggregate';
import { PaymentTransactionEntity } from '../../../database/entities/payment-transaction.entity';
import { CascadeAttemptEntity } from '../../../database/entities/cascade-attempt.entity';
import { Money } from '../domain/value-objects/money.value-object';
import { TransactionReference } from '../domain/value-objects/transaction-reference.value-object';
import { CardSummaryVO } from '../domain/value-objects/card-summary.value-object';
import { PaymentChannel, PaymentStatus } from '../../gateways/interfaces/payment-gateway-adapter.interface';

@Injectable()
export class TypeOrmPaymentTransactionRepository implements IPaymentTransactionRepository {
  private readonly logger = new Logger(TypeOrmPaymentTransactionRepository.name);

  constructor(
    @InjectRepository(PaymentTransactionEntity)
    private readonly txRepo: Repository<PaymentTransactionEntity>,
    @InjectRepository(CascadeAttemptEntity)
    private readonly cascadeRepo: Repository<CascadeAttemptEntity>,
  ) {}

  async save(aggregate: PaymentTransactionAggregate): Promise<void> {
    let entity = await this.txRepo.findOne({
      where: { id: aggregate.id },
      relations: ['cascadeAttempts'],
    });

    if (!entity) {
      entity = this.txRepo.create({
        id: aggregate.id,
        tenantId: aggregate.tenantId,
        merchantAccountId: aggregate.merchantAccountId,
        transactionReference: aggregate.reference.value,
        idempotencyKey: aggregate.idempotencyKey,
        amount: aggregate.money.amount,
        currency: aggregate.money.currency,
        channel: aggregate.channel,
        gatewayCode: aggregate.gatewayCode,
        status: aggregate.status,
        customerEmail: aggregate.customerEmail,
        customerReference: aggregate.customerReference,
        errorCode: aggregate.errorCode,
        errorMessage: aggregate.errorMessage,
        metadata: {
          ...aggregate.metadata,
          cardSummary: aggregate.cardSummary?.toJSON(),
        },
      });
    } else {
      entity.status = aggregate.status;
      entity.gatewayCode = aggregate.gatewayCode;
      entity.gatewayTransactionId = aggregate.gatewayTransactionId;
      entity.errorCode = aggregate.errorCode;
      entity.errorMessage = aggregate.errorMessage;
      entity.metadata = {
        ...aggregate.metadata,
        cardSummary: aggregate.cardSummary?.toJSON(),
      };
    }

    const savedTx = await this.txRepo.save(entity);

    // Persist any new cascade attempts
    for (const attempt of aggregate.cascadeAttempts) {
      const existing = await this.cascadeRepo.findOne({
        where: {
          paymentTransactionId: savedTx.id,
          attemptNumber: attempt.attemptNumber,
        },
      });

      if (!existing) {
        const attemptEntity = this.cascadeRepo.create({
          paymentTransactionId: savedTx.id,
          attemptNumber: attempt.attemptNumber,
          gatewayCode: attempt.gatewayCode,
          status: attempt.status,
          rawResponseCode: attempt.rawResponseCode,
          normalizedErrorCode: attempt.normalizedErrorCode,
          latencyMs: attempt.latencyMs,
        });
        await this.cascadeRepo.save(attemptEntity);
      }
    }
  }

  async findByReference(reference: string): Promise<PaymentTransactionAggregate | null> {
    const entity = await this.txRepo.findOne({
      where: { transactionReference: reference },
      relations: ['cascadeAttempts'],
    });

    if (!entity) return null;
    return this.toDomain(entity);
  }

  async findById(id: string): Promise<PaymentTransactionAggregate | null> {
    const entity = await this.txRepo.findOne({
      where: { id },
      relations: ['cascadeAttempts'],
    });

    if (!entity) return null;
    return this.toDomain(entity);
  }

  async findRecentByMerchant(merchantAccountId: string, limit = 10): Promise<PaymentTransactionAggregate[]> {
    const entities = await this.txRepo.find({
      where: { merchantAccountId },
      order: { createdAt: 'DESC' },
      take: limit,
      relations: ['cascadeAttempts'],
    });

    return entities.map((e) => this.toDomain(e));
  }

  private toDomain(entity: PaymentTransactionEntity): PaymentTransactionAggregate {
    let cardSummaryVO: CardSummaryVO | undefined;
    const cardData = (entity.metadata as any)?.cardSummary;
    if (cardData && cardData.last4) {
      try {
        cardSummaryVO = new CardSummaryVO({
          brand: cardData.brand,
          last4: cardData.last4,
          expMonth: cardData.expMonth,
          expYear: cardData.expYear,
          isDigitalWallet: cardData.isDigitalWallet,
          walletType: cardData.walletType,
        });
      } catch {
        // Safe fallback if cardData was incomplete
      }
    }

    const aggregate = new PaymentTransactionAggregate({
      id: entity.id,
      tenantId: entity.tenantId,
      merchantAccountId: entity.merchantAccountId,
      reference: new TransactionReference(entity.transactionReference),
      money: new Money(Number(entity.amount), entity.currency),
      channel: entity.channel as PaymentChannel,
      status: entity.status as PaymentStatus,
      gatewayCode: entity.gatewayCode,
      idempotencyKey: entity.idempotencyKey,
      gatewayTransactionId: entity.gatewayTransactionId,
      cardSummary: cardSummaryVO,
      errorCode: entity.errorCode,
      errorMessage: entity.errorMessage,
      customerEmail: entity.customerEmail,
      customerReference: entity.customerReference,
      metadata: entity.metadata || {},
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    });

    if (entity.cascadeAttempts) {
      for (const attempt of entity.cascadeAttempts) {
        aggregate.recordCascadeAttempt({
          attemptNumber: attempt.attemptNumber,
          gatewayCode: attempt.gatewayCode,
          status: attempt.status as PaymentStatus,
          rawResponseCode: attempt.rawResponseCode,
          normalizedErrorCode: attempt.normalizedErrorCode,
          latencyMs: attempt.latencyMs,
        });
      }
    }

    return aggregate;
  }
}
