import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

export enum DisputeStatus {
  PRE_ALERT_RECEIVED = 'PRE_ALERT_RECEIVED', // Ethoca / Verifi alert before chargeback hits
  DEFLECTED_AUTO_REFUNDED = 'DEFLECTED_AUTO_REFUNDED',
  CHARGEBACK_OPEN = 'CHARGEBACK_OPEN',
  REPRESENTMENT_SUBMITTED = 'REPRESENTMENT_SUBMITTED',
  WON = 'WON',
  LOST = 'LOST',
}

@Entity('disputes')
export class DisputeEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column('uuid')
  tenantId!: string;

  @Index()
  @Column({ length: 64 })
  disputeReference!: string;

  @Index()
  @Column({ length: 64 })
  transactionReference!: string;

  @Column('decimal', { precision: 12, scale: 2 })
  amount!: number;

  @Column({ length: 8, default: 'USD' })
  currency!: string;

  @Column({ length: 64, default: 'FRAUD_UNRECOGNIZED' })
  reasonCode!: string;

  @Column({
    type: 'enum',
    enum: DisputeStatus,
    default: DisputeStatus.PRE_ALERT_RECEIVED,
  })
  status!: DisputeStatus;

  @Column({ length: 32, default: 'ETHOCA' })
  source!: 'ETHOCA' | 'VERIFI' | 'VISA_VROL' | 'MASTERCARD_MCOM';

  @Column('boolean', { default: false })
  has3DSLiabilityShift!: boolean;

  @Column('jsonb', { default: {} })
  evidence!: Record<string, unknown>;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
