import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { StoredPaymentMethodRepositoryPort } from '../domain/ports/stored-payment-method-repository.port';
import { StoredPaymentMethodAggregate } from '../domain/aggregates/stored-payment-method.aggregate';
import { StoredPaymentMethodEntity } from '../../../database/entities/stored-payment-method.entity';
import { CardSummary } from '../domain/value-objects/card-summary.value-object';

@Injectable()
export class TypeormStoredPaymentMethodRepository implements StoredPaymentMethodRepositoryPort {
  constructor(
    @InjectRepository(StoredPaymentMethodEntity)
    private readonly repo: Repository<StoredPaymentMethodEntity>,
  ) {}

  async save(aggregate: StoredPaymentMethodAggregate): Promise<StoredPaymentMethodAggregate> {
    let entity = await this.repo.findOne({ where: { id: aggregate.id } });
    if (!entity) {
      entity = this.repo.create({
        id: aggregate.id,
        tenantId: aggregate.tenantId,
        merchantAccountId: '00000000-0000-0000-0000-000000000002',
        customerReference: aggregate.customerReference,
        gatewayToken: aggregate.gatewayToken,
        gatewayCode: 'STRIPE',
        cardBrand: aggregate.cardSummary.brand,
        maskedPan: aggregate.cardSummary.maskedPan,
        expMonth: aggregate.cardSummary.expMonth || '12',
        expYear: aggregate.cardSummary.expYear || '2030',
        isDefault: aggregate.isDefault,
        metadata: { isRevoked: aggregate.isRevoked },
      });
    } else {
      entity.isDefault = aggregate.isDefault;
      entity.metadata = { ...entity.metadata, isRevoked: aggregate.isRevoked };
    }

    const saved = await this.repo.save(entity);
    return this.toAggregate(saved);
  }

  async findById(id: string): Promise<StoredPaymentMethodAggregate | null> {
    const entity = await this.repo.findOne({ where: { id } });
    return entity ? this.toAggregate(entity) : null;
  }

  async findByCustomerReference(customerReference: string): Promise<StoredPaymentMethodAggregate[]> {
    const entities = await this.repo.find({
      where: { customerReference },
      order: { isDefault: 'DESC', createdAt: 'DESC' },
    });
    return entities.map((e) => this.toAggregate(e));
  }

  async clearDefaultsForCustomer(customerReference: string): Promise<void> {
    await this.repo.update({ customerReference }, { isDefault: false });
  }

  async revoke(id: string): Promise<void> {
    const entity = await this.repo.findOne({ where: { id } });
    if (entity) {
      entity.isDefault = false;
      entity.metadata = { ...entity.metadata, isRevoked: true };
      await this.repo.save(entity);
    }
  }

  private toAggregate(entity: StoredPaymentMethodEntity): StoredPaymentMethodAggregate {
    const last4 = entity.maskedPan?.slice(-4) || '4242';
    const cardSummary = CardSummary.fromTokenizedCard({
      last4,
      brand: entity.cardBrand,
      expiryMonth: entity.expMonth,
      expiryYear: entity.expYear,
    });

    const isRevoked = Boolean(entity.metadata?.isRevoked);

    return new StoredPaymentMethodAggregate(
      entity.id,
      entity.tenantId,
      entity.customerReference,
      entity.gatewayToken,
      cardSummary,
      entity.isDefault,
      isRevoked,
      entity.createdAt,
    );
  }
}
