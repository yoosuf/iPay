import { Injectable, Logger, Inject, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SUBSCRIPTION_REPOSITORY, SubscriptionRepositoryPort } from './domain/ports/subscription-repository.port';
import { SubscriptionAggregate } from './domain/aggregates/subscription.aggregate';
import { Money } from '../payments/domain/value-objects/money.value-object';
import { ExponentialBackoffDunningStrategy } from './domain/strategies/exponential-backoff-dunning.strategy';
import { IsString, IsNotEmpty, IsNumber, IsOptional, IsIn, Min } from 'class-validator';

export class CreateSubscriptionDto {
  @IsString()
  @IsOptional()
  tenantId?: string;

  @IsString()
  @IsNotEmpty()
  merchantAccountCode!: string;

  @IsString()
  @IsNotEmpty()
  customerReference!: string;

  @IsString()
  @IsNotEmpty()
  planCode!: string;

  @IsNumber()
  @Min(0.01)
  @IsNotEmpty()
  amount!: number;

  @IsString()
  @IsNotEmpty()
  currency!: string;

  @IsIn(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'])
  @IsOptional()
  billingInterval?: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

  @IsString()
  @IsOptional()
  storedPaymentMethodToken?: string;
}

@Injectable()
export class SubscriptionsService {
  private readonly logger = new Logger(SubscriptionsService.name);
  private readonly dunningStrategy = new ExponentialBackoffDunningStrategy();

  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY)
    private readonly subRepo: SubscriptionRepositoryPort,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async createSubscription(dto: CreateSubscriptionDto): Promise<SubscriptionAggregate> {
    const aggregate = SubscriptionAggregate.create({
      tenantId: dto.tenantId || '00000000-0000-0000-0000-000000000001',
      merchantAccountCode: dto.merchantAccountCode,
      customerReference: dto.customerReference,
      planCode: dto.planCode,
      amount: new Money(dto.amount, dto.currency),
      interval: dto.billingInterval || 'MONTHLY',
      storedPaymentMethodToken: dto.storedPaymentMethodToken,
    });

    const saved = await this.subRepo.save(aggregate);

    for (const event of aggregate.domainEvents) {
      this.eventEmitter.emit((event as { occurredAt: Date }).constructor.name, event);
    }

    this.logger.log(
      `📅 [Subscription Created] ID: ${saved.id}, Plan: ${saved.planCode}, Next Billing: ${saved.nextBillingAt}`,
    );
    return saved;
  }

  async getSubscription(id: string): Promise<SubscriptionAggregate> {
    const sub = await this.subRepo.findById(id);
    if (!sub) {
      throw new NotFoundException(`Subscription '${id}' not found`);
    }
    return sub;
  }

  async triggerBillingCycle(id: string): Promise<{ success: boolean; status: string }> {
    const sub = await this.getSubscription(id);

    sub.recordBillingSuccess();
    await this.subRepo.save(sub);

    for (const event of sub.domainEvents) {
      this.eventEmitter.emit((event as { occurredAt: Date }).constructor.name, event);
    }

    this.logger.log(`🔄 [Subscription Renewed] ID: ${sub.id}, Next Cycle: ${sub.nextBillingAt}`);
    return { success: true, status: sub.status };
  }

  async handleFailedBilling(id: string): Promise<{ status: string; nextRetryAt?: Date }> {
    const sub = await this.getSubscription(id);

    sub.recordBillingFailure(this.dunningStrategy);
    await this.subRepo.save(sub);

    for (const event of sub.domainEvents) {
      this.eventEmitter.emit((event as { occurredAt: Date }).constructor.name, event);
    }

    this.logger.warn(
      `⚠️ [Subscription Dunning] ID: ${sub.id}, Attempts: ${sub.dunningAttempts}, Status: ${sub.status}, Next Retry: ${sub.nextBillingAt}`,
    );
    return { status: sub.status, nextRetryAt: sub.nextBillingAt };
  }

  async cancelSubscription(id: string): Promise<SubscriptionAggregate> {
    const sub = await this.getSubscription(id);
    sub.cancel('User voluntary cancellation');
    const saved = await this.subRepo.save(sub);

    for (const event of sub.domainEvents) {
      this.eventEmitter.emit((event as { occurredAt: Date }).constructor.name, event);
    }

    this.logger.log(`🛑 [Subscription Canceled] ID: ${saved.id}`);
    return saved;
  }
}
