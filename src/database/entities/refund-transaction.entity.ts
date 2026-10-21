import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { PaymentTransactionEntity } from './payment-transaction.entity';

@Entity('refund_transactions')
export class RefundTransactionEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column('uuid')
  tenantId!: string;

  @Index()
  @Column('uuid')
  merchantAccountId!: string;

  @Index()
  @Column('uuid')
  paymentTransactionId!: string;

  @ManyToOne(() => PaymentTransactionEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'paymentTransactionId' })
  paymentTransaction!: PaymentTransactionEntity;

  @Index({ unique: true })
  @Column({ length: 64 })
  refundReference!: string;

  @Index({ unique: true })
  @Column({ length: 128, nullable: true })
  idempotencyKey?: string;

  @Column('decimal', { precision: 12, scale: 2 })
  amount!: number;

  @Column({ length: 8 })
  currency!: string;

  @Column({ length: 128, nullable: true })
  gatewayRefundId?: string;

  @Column({ length: 32, default: 'PENDING' })
  status!: 'PENDING' | 'SUCCESS' | 'FAILED';

  @Column({ length: 255, nullable: true })
  reason?: string;

  @Column('jsonb', { default: {} })
  metadata!: Record<string, unknown>;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
