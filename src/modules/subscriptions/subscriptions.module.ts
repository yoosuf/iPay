import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SubscriptionEntity } from './entities/subscription.entity';
import { SubscriptionsService } from './subscriptions.service';
import { SubscriptionsController } from './controllers/subscriptions.controller';
import { SUBSCRIPTION_REPOSITORY } from './domain/ports/subscription-repository.port';
import { TypeormSubscriptionRepository } from './infrastructure/typeorm-subscription.repository';

@Module({
  imports: [TypeOrmModule.forFeature([SubscriptionEntity])],
  controllers: [SubscriptionsController],
  providers: [
    SubscriptionsService,
    {
      provide: SUBSCRIPTION_REPOSITORY,
      useClass: TypeormSubscriptionRepository,
    },
  ],
  exports: [SubscriptionsService, SUBSCRIPTION_REPOSITORY, TypeOrmModule],
})
export class SubscriptionsModule {}
