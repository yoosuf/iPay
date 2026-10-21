import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

export enum EntryDirection {
  DEBIT = 'DEBIT',
  CREDIT = 'CREDIT',
}

@Entity('ledger_entries')
export class LedgerEntryEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column('uuid')
  tenantId!: string;

  @Index()
  @Column({ length: 64 })
  journalId!: string; // Groups matching balanced debits and credits

  @Index()
  @Column({ length: 64 })
  accountCode!: string;

  @Column({
    type: 'enum',
    enum: EntryDirection,
  })
  direction!: EntryDirection;

  @Column('decimal', { precision: 14, scale: 2 })
  amount!: number;

  @Column({ length: 8 })
  currency!: string;

  @Column({ length: 64 })
  transactionReference!: string;

  @Column({ length: 255, nullable: true })
  narration?: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
