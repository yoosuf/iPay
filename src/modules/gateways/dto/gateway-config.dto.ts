import {
  IsString,
  IsObject,
  IsOptional,
  IsIn,
  IsBoolean,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class UpsertGatewayConfigDto {
  @ApiProperty({ example: 'MA_GLOBAL_01', description: 'Merchant Account Identifier' })
  @IsString()
  merchantAccountCode!: string;

  @ApiProperty({
    example: 'STRIPE',
    description: 'Gateway/Provider code (e.g. STRIPE, CHECKOUT, NUVEI, CCBILL, APPLE_PAY, GOOGLE_PAY)',
  })
  @IsString()
  gatewayCode!: string;

  @ApiProperty({
    example: { apiKey: 'sk_live_123', apiSecret: 'sec_456' },
    description: 'Sensitive credentials and secrets to encrypt using AES-256-GCM',
  })
  @IsObject()
  credentials!: Record<string, any>;

  @ApiPropertyOptional({
    example: { publishableKey: 'pk_live_123', displayName: 'My Store' },
    description: 'Non-sensitive configuration exposed to frontend SDKs',
  })
  @IsObject()
  @IsOptional()
  publicConfig?: Record<string, any>;

  @ApiPropertyOptional({
    example: 'SANDBOX',
    enum: ['SANDBOX', 'PRODUCTION'],
    description: 'Target environment',
  })
  @IsIn(['SANDBOX', 'PRODUCTION'])
  @IsOptional()
  environment?: 'SANDBOX' | 'PRODUCTION';

  @ApiPropertyOptional({ example: true, description: 'Whether this provider is currently enabled' })
  @IsBoolean()
  @IsOptional()
  isEnabled?: boolean;
}

export class MaskedGatewayConfigResponseDto {
  id!: string;
  merchantAccountCode!: string;
  gatewayCode!: string;
  environment!: string;
  isEnabled!: boolean;
  publicConfig!: Record<string, any>;
  configuredSecrets!: string[];
  updatedAt!: Date;
}
