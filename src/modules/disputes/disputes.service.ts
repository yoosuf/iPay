import { Injectable, Logger, Inject, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DISPUTE_REPOSITORY, DisputeRepositoryPort } from './domain/ports/dispute-repository.port';
import { DisputeAggregate, DisputeSource } from './domain/aggregates/dispute.aggregate';
import { Money } from '../payments/domain/value-objects/money.value-object';
import { IsString, IsNotEmpty, IsNumber, IsOptional, IsIn, IsBoolean, Min } from 'class-validator';

export class IngestDisputeDto {
  @IsString()
  @IsOptional()
  tenantId?: string;

  @IsString()
  @IsNotEmpty()
  transactionReference!: string;

  @IsNumber()
  @Min(0.01)
  @IsNotEmpty()
  amount!: number;

  @IsString()
  @IsNotEmpty()
  currency!: string;

  @IsString()
  @IsNotEmpty()
  reasonCode!: string;

  @IsIn(['ETHOCA', 'VERIFI', 'VISA_VROL', 'MASTERCARD_MCOM'])
  @IsNotEmpty()
  source!: 'ETHOCA' | 'VERIFI' | 'VISA_VROL' | 'MASTERCARD_MCOM';

  @IsBoolean()
  @IsOptional()
  has3DSLiabilityShift?: boolean;
}

@Injectable()
export class DisputesService {
  private readonly logger = new Logger(DisputesService.name);

  constructor(
    @Inject(DISPUTE_REPOSITORY)
    private readonly disputeRepo: DisputeRepositoryPort,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /**
   * Ingests pre-chargeback alerts (Ethoca / Verifi) or formal disputes (Visa VROL / Mastercard MCOM).
   */
  async ingestDisputeAlert(dto: IngestDisputeDto): Promise<DisputeAggregate> {
    const aggregate = DisputeAggregate.ingest({
      tenantId: dto.tenantId || '00000000-0000-0000-0000-000000000001',
      transactionReference: dto.transactionReference,
      amount: new Money(dto.amount, dto.currency),
      reasonCode: dto.reasonCode,
      source: dto.source as DisputeSource,
      has3DSLiabilityShift: dto.has3DSLiabilityShift ?? false,
    });

    const saved = await this.disputeRepo.save(aggregate);

    for (const event of aggregate.domainEvents) {
      this.eventEmitter.emit((event as { occurredAt: Date }).constructor.name, event);
    }

    this.logger.warn(
      `🛡️ [Dispute Ingested] Ref: ${saved.disputeReference}, Tx: ${dto.transactionReference}, Source: ${dto.source}`,
    );

    return saved;
  }

  /**
   * Defuses an Ethoca / Verifi pre-alert via automated instant refund, preventing formal chargeback.
   */
  async defuseAlertWithRefund(disputeReference: string): Promise<DisputeAggregate> {
    const dispute = await this.getDisputeByRef(disputeReference);
    dispute.defuseWithRefund();
    const saved = await this.disputeRepo.save(dispute);

    for (const event of dispute.domainEvents) {
      this.eventEmitter.emit((event as { occurredAt: Date }).constructor.name, event);
    }

    this.logger.log(`🛡️ [Dispute Defused] Pre-alert ${disputeReference} refunded. Chargeback avoided!`);
    return saved;
  }

  async submitEvidence(id: string, evidenceData: Record<string, unknown>): Promise<DisputeAggregate> {
    const dispute = await this.disputeRepo.findById(id);
    if (!dispute) {
      throw new NotFoundException(`Dispute '${id}' not found`);
    }

    dispute.submitEvidence(evidenceData);
    const updated = await this.disputeRepo.save(dispute);

    for (const event of dispute.domainEvents) {
      this.eventEmitter.emit((event as { occurredAt: Date }).constructor.name, event);
    }

    this.logger.log(`📄 [Dispute Evidence Submitted] Ref: ${dispute.disputeReference}`);
    return updated;
  }

  async getDisputeByRef(disputeReference: string): Promise<DisputeAggregate> {
    const dispute = await this.disputeRepo.findByDisputeReference(disputeReference);
    if (!dispute) {
      throw new NotFoundException(`Dispute with reference '${disputeReference}' not found`);
    }
    return dispute;
  }
}
