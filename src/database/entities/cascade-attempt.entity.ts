import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { PaymentTransactionEntity } from './payment-transaction.entity';

@Entity('cascade_attempts')
export class CascadeAttemptEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column('uuid')
  paymentTransactionId!: string;

  @ManyToOne(() => PaymentTransactionEntity, (tx) => tx.cascadeAttempts, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'paymentTransactionId' })
  transaction!: PaymentTransactionEntity;

  @Column('int')
  attemptNumber!: number;

  @Column({ length: 32 })
  gatewayCode!: string;

  @Column({ length: 32 })
  status!: string; // 'CAPTURED', 'DECLINED', 'ERROR'

  @Column({ length: 64, nullable: true })
  rawResponseCode?: string;

  @Column({ length: 64, nullable: true })
  normalizedErrorCode?: string;

  @Column('int', { default: 0 })
  latencyMs!: number;

  @CreateDateColumn({ type: 'timestamptz' })
  attemptedAt!: Date;
}
