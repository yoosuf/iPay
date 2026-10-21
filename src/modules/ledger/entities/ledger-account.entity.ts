import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

export enum LedgerAccountType {
  CREATOR_WALLET = 'CREATOR_WALLET',
  PLATFORM_COMMISSION = 'PLATFORM_COMMISSION',
  GATEWAY_CLEARING = 'GATEWAY_CLEARING',
  RESERVE_HOLD = 'RESERVE_HOLD',
}

@Entity('ledger_accounts')
export class LedgerAccountEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column('uuid')
  tenantId!: string;

  @Index({ unique: true })
  @Column({ length: 64 })
  accountCode!: string;

  @Column({ length: 128 })
  accountName!: string;

  @Column({
    type: 'enum',
    enum: LedgerAccountType,
    default: LedgerAccountType.CREATOR_WALLET,
  })
  type!: LedgerAccountType;

  @Column({ length: 8, default: 'USD' })
  currency!: string;

  @Column('decimal', { precision: 14, scale: 2, default: 0.0 })
  balance!: number;

  @Column('decimal', { precision: 14, scale: 2, default: 0.0 })
  availableForPayout!: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
