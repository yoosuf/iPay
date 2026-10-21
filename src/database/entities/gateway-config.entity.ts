import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

export interface EncryptedCredentialsPayload {
  ciphertext: string;
  iv: string;
  authTag: string;
}

@Entity('gateway_configs')
@Index(['merchantAccountId', 'gatewayCode', 'environment'], { unique: true })
export class GatewayConfigEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column('uuid')
  tenantId!: string;

  @Index()
  @Column('uuid')
  merchantAccountId!: string;

  @Index()
  @Column({ length: 64 })
  gatewayCode!: string; // 'STRIPE', 'CHECKOUT', 'NUVEI', 'CCBILL', 'APPLE_PAY', 'GOOGLE_PAY', etc.

  @Column('jsonb')
  encryptedCredentials!: EncryptedCredentialsPayload;

  @Column('jsonb', { default: {} })
  publicConfig!: Record<string, any>;

  @Column({ length: 32, default: 'SANDBOX' })
  environment!: 'SANDBOX' | 'PRODUCTION';

  @Column({ default: true })
  isEnabled!: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
