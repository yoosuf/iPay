import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DisputeRepositoryPort } from '../domain/ports/dispute-repository.port';
import { DisputeAggregate, DisputeSource } from '../domain/aggregates/dispute.aggregate';
import { DisputeEntity } from '../entities/dispute.entity';
import { Money } from '../../payments/domain/value-objects/money.value-object';

@Injectable()
export class TypeormDisputeRepository implements DisputeRepositoryPort {
  private readonly logger = new Logger(TypeormDisputeRepository.name);

  constructor(
    @InjectRepository(DisputeEntity)
    private readonly repo: Repository<DisputeEntity>,
  ) {}

  async save(aggregate: DisputeAggregate): Promise<DisputeAggregate> {
    let entity = await this.repo.findOne({ where: { id: aggregate.id } });
    if (!entity) {
      entity = this.repo.create({
        id: aggregate.id,
        tenantId: aggregate.tenantId,
        disputeReference: aggregate.disputeReference,
        transactionReference: aggregate.transactionReference,
        amount: aggregate.amount.amount,
        currency: aggregate.amount.currency,
        reasonCode: aggregate.reasonCode,
        source: aggregate.source,
        has3DSLiabilityShift: aggregate.has3DSLiabilityShift,
        status: aggregate.status,
        evidence: { ...aggregate.evidence },
        createdAt: aggregate.createdAt,
      });
    } else {
      entity.status = aggregate.status;
      entity.evidence = { ...aggregate.evidence };
    }

    const saved = await this.repo.save(entity);
    return this.toAggregate(saved);
  }

  async findById(id: string): Promise<DisputeAggregate | null> {
    const entity = await this.repo.findOne({ where: { id } });
    return entity ? this.toAggregate(entity) : null;
  }

  async findByDisputeReference(disputeReference: string): Promise<DisputeAggregate | null> {
    const entity = await this.repo.findOne({ where: { disputeReference } });
    return entity ? this.toAggregate(entity) : null;
  }

  async findByTransactionReference(transactionReference: string): Promise<DisputeAggregate[]> {
    const entities = await this.repo.find({ where: { transactionReference } });
    return entities.map((e) => this.toAggregate(e));
  }

  private toAggregate(entity: DisputeEntity): DisputeAggregate {
    return new DisputeAggregate(
      entity.id,
      entity.tenantId,
      entity.disputeReference,
      entity.transactionReference,
      new Money(Number(entity.amount), entity.currency),
      entity.reasonCode,
      entity.source as DisputeSource,
      entity.has3DSLiabilityShift,
      entity.status,
      entity.evidence || {},
      entity.createdAt,
    );
  }
}
