import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

@Entity('merchant_accounts')
export class MerchantAccountEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column('uuid')
  tenantId!: string;

  @Column({ unique: true, length: 64 })
  code!: string;

  @Column({ length: 255 })
  name!: string;

  @Column({ default: 'GLOBAL' })
  businessType!: string; // 'ECOM', 'SAAS', 'CREATOR', 'RETAIL_POS'

  @Column({ length: 3, default: 'USD' })
  defaultCurrency!: string;

  @Column({ default: true })
  isActive!: boolean;

  @Column('simple-json', { nullable: true })
  defaultSplitRules?: Record<string, unknown>;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
