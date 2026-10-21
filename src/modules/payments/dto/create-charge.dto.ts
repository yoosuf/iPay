import {
  IsString,
  IsNumber,
  IsPositive,
  IsOptional,
  IsIn,
  IsObject,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  PaymentChannel,
  CurrencyCode,
} from '../../gateways/interfaces/payment-gateway-adapter.interface';

export class CardDetailsDto {
  @ApiPropertyOptional({ example: '4242424242424242' })
  @IsString()
  @IsOptional()
  cardNumber?: string;

  @ApiPropertyOptional({ example: '424242' })
  @IsString()
  @IsOptional()
  bin?: string;

  @ApiPropertyOptional({ example: '4242' })
  @IsString()
  @IsOptional()
  last4?: string;

  @ApiPropertyOptional({ example: '12' })
  @IsString()
  @IsOptional()
  expMonth?: string;

  @ApiPropertyOptional({ example: '2028' })
  @IsString()
  @IsOptional()
  expYear?: string;

  @ApiPropertyOptional({ example: '123' })
  @IsString()
  @IsOptional()
  cvv?: string;
}

export class CreateChargeDto {
  @ApiProperty({ example: 'MA_GLOBAL_01', description: 'Merchant Account Identifier' })
  @IsString()
  merchantAccountCode!: string;

  @ApiProperty({ example: 49.99, description: 'Transaction amount' })
  @IsNumber()
  @IsPositive()
  amount!: number;

  @ApiProperty({ example: 'USD', description: 'ISO 4217 Currency (USD, EUR, BRL) or CRYPTO (USDT, USDC)' })
  @IsString()
  currency!: CurrencyCode;

  @ApiProperty({
    example: 'WEB_PAY',
    enum: ['CARD_PRESENT', 'WEB_PAY', 'TOKEN_PAY', 'QR', 'APM_INSTANT', 'CRYPTO'],
  })
  @IsIn(['CARD_PRESENT', 'WEB_PAY', 'TOKEN_PAY', 'QR', 'APM_INSTANT', 'CRYPTO'])
  channel!: PaymentChannel;

  @ApiProperty({ example: 'TX-20261021-99882', description: 'Unique Merchant Transaction Reference' })
  @IsString()
  transactionReference!: string;

  @ApiPropertyOptional({ example: 'tok_visa_4242_sec', description: 'Saved payment token for 1-click pay' })
  @IsString()
  @IsOptional()
  paymentToken?: string;

  @ApiPropertyOptional({ type: () => CardDetailsDto })
  @ValidateNested()
  @Type(() => CardDetailsDto)
  @IsOptional()
  cardDetails?: CardDetailsDto;

  @ApiPropertyOptional({ example: 'customer@example.com' })
  @IsString()
  @IsOptional()
  customerEmail?: string;

  @ApiPropertyOptional({ example: 'CUST-1049' })
  @IsString()
  @IsOptional()
  customerReference?: string;

  @ApiPropertyOptional({ example: 'BR', description: 'Billing country code' })
  @IsString()
  @IsOptional()
  billingCountry?: string;

  @ApiPropertyOptional({ example: 'Monthly VIP Membership' })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ example: { applicationType: 'creator_platform', creatorId: 'CR-101' } })
  @IsObject()
  @IsOptional()
  metadata?: Record<string, unknown>;
}
