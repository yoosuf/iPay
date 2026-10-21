import { PaymentTransactionAggregate } from '../aggregates/payment-transaction.aggregate';

export const PAYMENT_TRANSACTION_REPOSITORY = 'IPaymentTransactionRepository';

export interface IPaymentTransactionRepository {
  save(aggregate: PaymentTransactionAggregate): Promise<void>;
  findByReference(reference: string): Promise<PaymentTransactionAggregate | null>;
  findById(id: string): Promise<PaymentTransactionAggregate | null>;
  findRecentByMerchant(merchantAccountId: string, limit?: number): Promise<PaymentTransactionAggregate[]>;
}
