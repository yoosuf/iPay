import {
  IsString,
  IsOptional,
  IsBoolean,
  IsNumber,
  IsPositive,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CardDetailsDto } from './create-charge.dto';
import { CurrencyCode } from '../../gateways/interfaces/payment-gateway-adapter.interface';

export class RegisterTokenDto {
  @ApiProperty({ example: 'MA_GLOBAL_01', description: 'Merchant account code' })
  @IsString()
  merchantAccountCode!: string;

  @ApiProperty({ example: 'cust_987654321', description: 'Customer unique reference identifier' })
  @IsString()
  customerReference!: string;

  @ApiProperty({ type: CardDetailsDto, description: 'Card instrument data to tokenize' })
  @ValidateNested()
  @Type(() => CardDetailsDto)
  cardDetails!: CardDetailsDto;

  @ApiPropertyOptional({ example: true, description: 'Mark as default payment method' })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @ApiPropertyOptional({ description: 'Additional token metadata' })
  @IsOptional()
  metadata?: Record<string, unknown>;
}

export class ChargeTokenDto {
  @ApiProperty({ example: 'MA_GLOBAL_01' })
  @IsString()
  merchantAccountCode!: string;

  @ApiProperty({ example: 'TX-SUB-001', description: 'Unique transaction reference' })
  @IsString()
  transactionReference!: string;

  @ApiProperty({ example: 'f81d4fae-7dec-11d0-a765-00a0c91e6bf6', description: 'Stored payment method ID' })
  @IsString()
  tokenId!: string;

  @ApiProperty({ example: 49.99 })
  @IsNumber()
  @IsPositive()
  amount!: number;

  @ApiProperty({ example: 'USD' })
  @IsString()
  currency!: CurrencyCode;

  @ApiPropertyOptional({ example: 'customer@example.com' })
  @IsOptional()
  @IsString()
  customerEmail?: string;

  @ApiPropertyOptional()
  @IsOptional()
  metadata?: Record<string, unknown>;
}

export class StoredPaymentMethodResponseDto {
  @ApiProperty({ example: 'f81d4fae-7dec-11d0-a765-00a0c91e6bf6' })
  id!: string;

  @ApiProperty({ example: 'cust_987654321' })
  customerReference!: string;

  @ApiProperty({ example: 'tok_live_12345' })
  gatewayToken!: string;

  @ApiProperty({ example: 'STRIPE' })
  gatewayCode!: string;

  @ApiProperty({ example: 'VISA' })
  cardBrand!: string;

  @ApiProperty({ example: '**** **** **** 4242' })
  maskedPan!: string;

  @ApiProperty({ example: '12' })
  expMonth!: string;

  @ApiProperty({ example: '2028' })
  expYear!: string;

  @ApiProperty({ example: true })
  isDefault!: boolean;

  @ApiProperty({ example: '2026-10-21T20:30:00.000Z' })
  createdAt!: Date;
}
