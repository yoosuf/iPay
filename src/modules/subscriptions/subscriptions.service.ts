import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SubscriptionEntity, SubscriptionStatus } from './entities/subscription.entity';
import { SubscriptionBilledEvent } from '../../common/events/domain-events';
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

  constructor(
    @InjectRepository(SubscriptionEntity)
    private readonly subRepo: Repository<SubscriptionEntity>,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async createSubscription(dto: CreateSubscriptionDto): Promise<SubscriptionEntity> {
    const nextBilling = new Date();
    nextBilling.setMonth(nextBilling.getMonth() + 1); // 1 month ahead by default

    const sub = this.subRepo.create({
      tenantId: dto.tenantId || '00000000-0000-0000-0000-000000000001',
      merchantAccountCode: dto.merchantAccountCode,
      customerReference: dto.customerReference,
      planCode: dto.planCode,
      amount: dto.amount,
      currency: dto.currency,
      billingInterval: dto.billingInterval || 'MONTHLY',
      status: SubscriptionStatus.ACTIVE,
      storedPaymentMethodToken: dto.storedPaymentMethodToken,
      dunningAttempts: 0,
      nextBillingAt: nextBilling,
    });

    const saved = await this.subRepo.save(sub);
    this.logger.log(`📅 [Subscription Created] ID: ${saved.id}, Plan: ${saved.planCode}, Next Billing: ${saved.nextBillingAt}`);
    return saved;
  }

  async getSubscription(id: string): Promise<SubscriptionEntity> {
    const sub = await this.subRepo.findOne({ where: { id } });
    if (!sub) {
      throw new NotFoundException(`Subscription '${id}' not found`);
    }
    return sub;
  }

  async triggerBillingCycle(id: string): Promise<{ success: boolean; status: string }> {
    const sub = await this.getSubscription(id);

    // Emit domain event for billing
    this.eventEmitter.emit(
      SubscriptionBilledEvent.EVENT_NAME,
      new SubscriptionBilledEvent(
        sub.tenantId,
        sub.id,
        sub.planCode,
        Number(sub.amount),
        sub.currency,
        'SUCCESS',
      ),
    );

    // Advance billing cycle
    const next = new Date();
    next.setMonth(next.getMonth() + 1);
    sub.nextBillingAt = next;
    sub.status = SubscriptionStatus.ACTIVE;
    sub.dunningAttempts = 0;
    await this.subRepo.save(sub);

    this.logger.log(`🔄 [Subscription Renewed] ID: ${sub.id}, Next Cycle: ${sub.nextBillingAt}`);
    return { success: true, status: 'RENEWED' };
  }

  async cancelSubscription(id: string): Promise<SubscriptionEntity> {
    const sub = await this.getSubscription(id);
    sub.status = SubscriptionStatus.CANCELED;
    return this.subRepo.save(sub);
  }
}
