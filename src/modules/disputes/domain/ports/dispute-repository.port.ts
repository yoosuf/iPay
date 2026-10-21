import { DisputeAggregate } from '../aggregates/dispute.aggregate';

export const DISPUTE_REPOSITORY = Symbol('DISPUTE_REPOSITORY');

export interface DisputeRepositoryPort {
  save(aggregate: DisputeAggregate): Promise<DisputeAggregate>;
  findById(id: string): Promise<DisputeAggregate | null>;
  findByDisputeReference(disputeReference: string): Promise<DisputeAggregate | null>;
  findByTransactionReference(transactionReference: string): Promise<DisputeAggregate[]>;
}
