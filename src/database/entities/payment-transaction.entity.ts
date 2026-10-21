import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  OneToMany,
} from 'typeorm';
import { CascadeAttemptEntity } from './cascade-attempt.entity';

@Entity('payment_transactions')
export class PaymentTransactionEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column('uuid')
  tenantId!: string;

  @Index()
  @Column('uuid')
  merchantAccountId!: string;

  @Index({ unique: true })
  @Column({ length: 64 })
  transactionReference!: string;

  @Index({ unique: true })
  @Column({ length: 128, nullable: true })
  idempotencyKey?: string;

  @Column('decimal', { precision: 12, scale: 2 })
  amount!: number;

  @Column({ length: 8 })
  currency!: string;

  @Column({ length: 32 })
  channel!: string;

  @Column({ length: 32 })
  gatewayCode!: string;

  @Column({ length: 128, nullable: true })
  gatewayTransactionId?: string;

  @Column({ length: 32, default: 'INITIATED' })
  status!: string;

  @Column({ length: 255, nullable: true })
  customerEmail?: string;

  @Column({ length: 128, nullable: true })
  customerReference?: string;

  @Column({ length: 64, nullable: true })
  errorCode?: string;

  @Column('text', { nullable: true })
  errorMessage?: string;

  @Column('jsonb', { default: {} })
  metadata!: Record<string, unknown>;

  @OneToMany(() => CascadeAttemptEntity, (attempt) => attempt.transaction, { cascade: true })
  cascadeAttempts!: CascadeAttemptEntity[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
