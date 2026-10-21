import { Test, TestingModule } from '@nestjs/testing';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SubscriptionsService } from './subscriptions.service';
import { SUBSCRIPTION_REPOSITORY, SubscriptionRepositoryPort } from './domain/ports/subscription-repository.port';
import { SubscriptionAggregate } from './domain/aggregates/subscription.aggregate';
import { Money } from '../payments/domain/value-objects/money.value-object';
import { SubscriptionStatus } from './entities/subscription.entity';

describe('SubscriptionsService (DDD & Dunning)', () => {
  let service: SubscriptionsService;
  let mockRepo: jest.Mocked<SubscriptionRepositoryPort>;
  let mockEventEmitter: jest.Mocked<EventEmitter2>;

  beforeEach(async () => {
    mockRepo = {
      save: jest.fn().mockImplementation(async (sub) => sub),
      findById: jest.fn(),
      findByCustomerReference: jest.fn(),
    };

    mockEventEmitter = {
      emit: jest.fn(),
    } as unknown as jest.Mocked<EventEmitter2>;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SubscriptionsService,
        {
          provide: SUBSCRIPTION_REPOSITORY,
          useValue: mockRepo,
        },
        {
          provide: EventEmitter2,
          useValue: mockEventEmitter,
        },
      ],
    }).compile();

    service = module.get<SubscriptionsService>(SubscriptionsService);
  });

  it('should create subscription and emit domain events', async () => {
    const sub = await service.createSubscription({
      merchantAccountCode: 'MA_CREATOR_ALICE',
      customerReference: 'CUST-100',
      planCode: 'PREMIUM_MONTHLY',
      amount: 19.99,
      currency: 'USD',
      billingInterval: 'MONTHLY',
    });

    expect(sub.id).toBeDefined();
    expect(sub.status).toBe(SubscriptionStatus.ACTIVE);
    expect(mockRepo.save).toHaveBeenCalled();
    expect(mockEventEmitter.emit).toHaveBeenCalled();
  });

  it('should advance billing cycle via triggerBillingCycle', async () => {
    const existing = SubscriptionAggregate.create({
      tenantId: 'tenant-1',
      merchantAccountCode: 'MA_CREATOR_ALICE',
      customerReference: 'CUST-100',
      planCode: 'PREMIUM_MONTHLY',
      amount: new Money(19.99, 'USD'),
    });
    mockRepo.findById.mockResolvedValue(existing);

    const result = await service.triggerBillingCycle(existing.id);

    expect(result.success).toBe(true);
    expect(result.status).toBe(SubscriptionStatus.ACTIVE);
    expect(mockRepo.save).toHaveBeenCalled();
  });

  it('should handle failed billing with smart dunning retry', async () => {
    const existing = SubscriptionAggregate.create({
      tenantId: 'tenant-1',
      merchantAccountCode: 'MA_CREATOR_ALICE',
      customerReference: 'CUST-100',
      planCode: 'PREMIUM_MONTHLY',
      amount: new Money(19.99, 'USD'),
    });
    mockRepo.findById.mockResolvedValue(existing);

    const result = await service.handleFailedBilling(existing.id);

    expect(result.status).toBe(SubscriptionStatus.PAST_DUE);
    expect(result.nextRetryAt).toBeDefined();
    expect(mockRepo.save).toHaveBeenCalled();
  });

  it('should cancel subscription', async () => {
    const existing = SubscriptionAggregate.create({
      tenantId: 'tenant-1',
      merchantAccountCode: 'MA_CREATOR_ALICE',
      customerReference: 'CUST-100',
      planCode: 'PREMIUM_MONTHLY',
      amount: new Money(19.99, 'USD'),
    });
    mockRepo.findById.mockResolvedValue(existing);

    const canceled = await service.cancelSubscription(existing.id);
    expect(canceled.status).toBe(SubscriptionStatus.CANCELED);
    expect(mockRepo.save).toHaveBeenCalled();
  });
});
