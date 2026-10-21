import { SubscriptionAggregate } from '../aggregates/subscription.aggregate';

export const SUBSCRIPTION_REPOSITORY = Symbol('SUBSCRIPTION_REPOSITORY');

export interface SubscriptionRepositoryPort {
  save(aggregate: SubscriptionAggregate): Promise<SubscriptionAggregate>;
  findById(id: string): Promise<SubscriptionAggregate | null>;
  findByCustomerReference(customerReference: string): Promise<SubscriptionAggregate[]>;
}
