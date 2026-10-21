import { StoredPaymentMethodAggregate } from '../aggregates/stored-payment-method.aggregate';

export const STORED_PAYMENT_METHOD_REPOSITORY = Symbol('STORED_PAYMENT_METHOD_REPOSITORY');

export interface StoredPaymentMethodRepositoryPort {
  save(aggregate: StoredPaymentMethodAggregate): Promise<StoredPaymentMethodAggregate>;
  findById(id: string): Promise<StoredPaymentMethodAggregate | null>;
  findByCustomerReference(customerReference: string): Promise<StoredPaymentMethodAggregate[]>;
  clearDefaultsForCustomer(customerReference: string): Promise<void>;
  revoke(id: string): Promise<void>;
}
