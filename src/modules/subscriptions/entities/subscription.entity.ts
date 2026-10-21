import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

export enum SubscriptionStatus {
  ACTIVE = 'ACTIVE',
  PAST_DUE = 'PAST_DUE',
  DUNNING = 'DUNNING',
  CANCELED = 'CANCELED',
  EXPIRED = 'EXPIRED',
}

@Entity('subscriptions')
export class SubscriptionEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column('uuid')
  tenantId!: string;

  @Index()
  @Column({ length: 64 })
  merchantAccountCode!: string;

  @Index()
  @Column({ length: 128 })
  customerReference!: string;

  @Column({ length: 64 })
  planCode!: string;

  @Column('decimal', { precision: 10, scale: 2 })
  amount!: number;

  @Column({ length: 8, default: 'USD' })
  currency!: string;

  @Column({ length: 32, default: 'MONTHLY' })
  billingInterval!: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

  @Column({
    type: 'enum',
    enum: SubscriptionStatus,
    default: SubscriptionStatus.ACTIVE,
  })
  status!: SubscriptionStatus;

  @Column({ length: 128, nullable: true })
  storedPaymentMethodToken?: string;

  @Column('int', { default: 0 })
  dunningAttempts!: number;

  @Column({ type: 'timestamptz', nullable: true })
  nextBillingAt!: Date;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
