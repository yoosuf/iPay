import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

@Entity('stored_payment_methods')
export class StoredPaymentMethodEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column('uuid')
  tenantId!: string;

  @Index()
  @Column('uuid')
  merchantAccountId!: string;

  @Index()
  @Column({ length: 128 })
  customerReference!: string;

  @Column({ length: 128 })
  gatewayToken!: string;

  @Column({ length: 32 })
  gatewayCode!: string;

  @Column({ length: 32, default: 'VISA' })
  cardBrand!: string;

  @Column({ length: 32 })
  maskedPan!: string; // e.g. '**** **** **** 4242'

  @Column({ length: 4 })
  expMonth!: string;

  @Column({ length: 4 })
  expYear!: string;

  @Column({ type: 'boolean', default: false })
  isDefault!: boolean;

  @Column('jsonb', { default: {} })
  metadata!: Record<string, unknown>;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
