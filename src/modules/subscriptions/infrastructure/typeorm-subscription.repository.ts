import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SubscriptionRepositoryPort } from '../domain/ports/subscription-repository.port';
import { SubscriptionAggregate } from '../domain/aggregates/subscription.aggregate';
import { SubscriptionEntity } from '../entities/subscription.entity';
import { Money } from '../../payments/domain/value-objects/money.value-object';
import { BillingCycle } from '../domain/value-objects/billing-cycle.value-object';

@Injectable()
export class TypeormSubscriptionRepository implements SubscriptionRepositoryPort {
  private readonly logger = new Logger(TypeormSubscriptionRepository.name);

  constructor(
    @InjectRepository(SubscriptionEntity)
    private readonly repo: Repository<SubscriptionEntity>,
  ) {}

  async save(aggregate: SubscriptionAggregate): Promise<SubscriptionAggregate> {
    let entity = await this.repo.findOne({ where: { id: aggregate.id } });
    if (!entity) {
      entity = this.repo.create({
        id: aggregate.id,
        tenantId: aggregate.tenantId,
        merchantAccountCode: aggregate.merchantAccountCode,
        customerReference: aggregate.customerReference,
        planCode: aggregate.planCode,
        amount: aggregate.amount.amount,
        currency: aggregate.amount.currency,
        billingInterval: aggregate.billingCycle.interval,
        status: aggregate.status,
        storedPaymentMethodToken: aggregate.storedPaymentMethodToken,
        dunningAttempts: aggregate.dunningAttempts,
        nextBillingAt: aggregate.nextBillingAt,
        createdAt: aggregate.createdAt,
      });
    } else {
      entity.status = aggregate.status;
      entity.storedPaymentMethodToken = aggregate.storedPaymentMethodToken;
      entity.dunningAttempts = aggregate.dunningAttempts;
      entity.nextBillingAt = aggregate.nextBillingAt;
    }

    const saved = await this.repo.save(entity);
    return this.toAggregate(saved);
  }

  async findById(id: string): Promise<SubscriptionAggregate | null> {
    const entity = await this.repo.findOne({ where: { id } });
    return entity ? this.toAggregate(entity) : null;
  }

  async findByCustomerReference(customerReference: string): Promise<SubscriptionAggregate[]> {
    const entities = await this.repo.find({ where: { customerReference } });
    return entities.map((e) => this.toAggregate(e));
  }

  private toAggregate(entity: SubscriptionEntity): SubscriptionAggregate {
    return new SubscriptionAggregate(
      entity.id,
      entity.tenantId,
      entity.merchantAccountCode,
      entity.customerReference,
      entity.planCode,
      new Money(Number(entity.amount), entity.currency),
      new BillingCycle(entity.billingInterval),
      entity.status,
      entity.dunningAttempts,
      entity.nextBillingAt,
      entity.storedPaymentMethodToken,
      entity.createdAt,
    );
  }
}
