import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DisputeEntity, DisputeStatus } from './entities/dispute.entity';
import { DisputeOpenedEvent } from '../../common/events/domain-events';
import { v4 as uuidv4 } from 'uuid';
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
    @InjectRepository(DisputeEntity)
    private readonly disputeRepo: Repository<DisputeEntity>,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /**
   * Ingests pre-chargeback alerts (Ethoca / Verifi) to deflect chargebacks before bank fees occur.
   */
  async ingestDisputeAlert(dto: IngestDisputeDto): Promise<DisputeEntity> {
    const disputeReference = `DSP-${Date.now()}-${uuidv4().slice(0, 6)}`;
    const isPreAlert = dto.source === 'ETHOCA' || dto.source === 'VERIFI';

    const dispute = this.disputeRepo.create({
      tenantId: dto.tenantId || '00000000-0000-0000-0000-000000000001',
      disputeReference,
      transactionReference: dto.transactionReference,
      amount: dto.amount,
      currency: dto.currency,
      reasonCode: dto.reasonCode,
      source: dto.source,
      has3DSLiabilityShift: dto.has3DSLiabilityShift ?? false,
      status: isPreAlert ? DisputeStatus.PRE_ALERT_RECEIVED : DisputeStatus.CHARGEBACK_OPEN,
    });

    const saved = await this.disputeRepo.save(dispute);
    this.logger.warn(`🛡️ [Dispute Ingested] Ref: ${disputeReference}, Tx: ${dto.transactionReference}, Source: ${dto.source}`);

    // Emit domain event for notifications / auto-deflection
    this.eventEmitter.emit(
      DisputeOpenedEvent.EVENT_NAME,
      new DisputeOpenedEvent(
        saved.tenantId,
        'MA_DEFAULT',
        saved.transactionReference,
        saved.disputeReference,
        Number(saved.amount),
        saved.currency,
        saved.reasonCode,
        isPreAlert ? 'ETHOCA_ALERT' : 'GATEWAY_CHARGEBACK',
      ),
    );

    return saved;
  }

  async submitEvidence(id: string, evidenceData: Record<string, unknown>): Promise<DisputeEntity> {
    const dispute = await this.disputeRepo.findOne({ where: { id } });
    if (!dispute) {
      throw new NotFoundException(`Dispute '${id}' not found`);
    }

    dispute.evidence = evidenceData;
    dispute.status = DisputeStatus.REPRESENTMENT_SUBMITTED;
    const updated = await this.disputeRepo.save(dispute);
    this.logger.log(`📄 [Dispute Evidence Submitted] Ref: ${dispute.disputeReference}`);
    return updated;
  }

  async getDisputeByRef(disputeReference: string): Promise<DisputeEntity> {
    const dispute = await this.disputeRepo.findOne({ where: { disputeReference } });
    if (!dispute) {
      throw new NotFoundException(`Dispute with reference '${disputeReference}' not found`);
    }
    return dispute;
  }
}
