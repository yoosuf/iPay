import {
  IsString,
  IsNumber,
  IsPositive,
  IsOptional,
  IsUrl,
  IsArray,
  IsEmail,
  ValidateNested,
  IsIn,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CurrencyCode } from '../../gateways/interfaces/payment-gateway-adapter.interface';

export class CheckoutLineItemDto {
  @ApiProperty({ example: 'SaaS Pro Monthly Subscription', description: 'Item title or service name' })
  @IsString()
  name!: string;

  @ApiProperty({ example: 1, description: 'Quantity of items' })
  @IsNumber()
  @IsPositive()
  quantity!: number;

  @ApiProperty({ example: 49.99, description: 'Unit price in standard currency units' })
  @IsNumber()
  @IsPositive()
  unitAmount!: number;
}

export class CreateCheckoutSessionDto {
  @ApiProperty({ example: 'MA_GLOBAL_01', description: 'Merchant account identifier' })
  @IsString()
  merchantAccountCode!: string;

  @ApiProperty({ example: 49.99, description: 'Total charge amount' })
  @IsNumber()
  @IsPositive()
  amount!: number;

  @ApiProperty({ example: 'USD', description: 'Three-letter ISO-4217 currency code' })
  @IsString()
  currency!: CurrencyCode;

  @ApiProperty({ example: 'https://merchant.com/order/success', description: 'Redirect URL on payment completion' })
  @IsUrl({ require_tld: false })
  successUrl!: string;

  @ApiProperty({ example: 'https://merchant.com/order/cancel', description: 'Redirect URL if customer cancels' })
  @IsUrl({ require_tld: false })
  cancelUrl!: string;

  @ApiPropertyOptional({ example: 'buyer@example.com', description: 'Pre-filled customer email address' })
  @IsOptional()
  @IsEmail()
  customerEmail?: string;

  @ApiPropertyOptional({ example: 30, description: 'Session validity window in minutes (default: 30, max: 1440)' })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  expiresInMinutes?: number;

  @ApiPropertyOptional({
    example: ['CARD', 'APPLE_PAY', 'GOOGLE_PAY'],
    description: 'List of payment channels and wallets enabled for this session',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  allowedPaymentMethods?: string[];

  @ApiPropertyOptional({ type: [CheckoutLineItemDto], description: 'Optional line items for order breakdown' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CheckoutLineItemDto)
  lineItems?: CheckoutLineItemDto[];

  @ApiPropertyOptional({ example: { orderId: 'ord_12345' }, description: 'Merchant custom metadata' })
  @IsOptional()
  metadata?: Record<string, unknown>;
}

export type CheckoutSessionStatus = 'OPEN' | 'COMPLETED' | 'EXPIRED';

export class CheckoutSessionResponseDto {
  @ApiProperty({ example: 'cs_live_98a76bc45d2e' })
  sessionId!: string;

  @ApiProperty({ example: 'https://checkout.hs-payments.com/pay/cs_live_98a76bc45d2e' })
  sessionUrl!: string;

  @ApiProperty({ example: 'MA_GLOBAL_01' })
  merchantAccountCode!: string;

  @ApiProperty({ example: 49.99 })
  amount!: number;

  @ApiProperty({ example: 'USD' })
  currency!: CurrencyCode;

  @ApiProperty({ enum: ['OPEN', 'COMPLETED', 'EXPIRED'], example: 'OPEN' })
  status!: CheckoutSessionStatus;

  @ApiProperty({ example: 'https://merchant.com/order/success' })
  successUrl!: string;

  @ApiProperty({ example: 'https://merchant.com/order/cancel' })
  cancelUrl!: string;

  @ApiPropertyOptional({ example: 'buyer@example.com' })
  customerEmail?: string;

  @ApiProperty({ example: ['CARD', 'APPLE_PAY', 'GOOGLE_PAY'] })
  allowedPaymentMethods!: string[];

  @ApiPropertyOptional({ type: [CheckoutLineItemDto] })
  lineItems?: CheckoutLineItemDto[];

  @ApiProperty({ example: '2026-10-21T21:00:00.000Z' })
  expiresAt!: string;

  @ApiProperty({ example: '2026-10-21T20:30:00.000Z' })
  createdAt!: string;

  @ApiPropertyOptional({ example: 'tx_987654321' })
  paymentTransactionId?: string;

  @ApiPropertyOptional()
  metadata?: Record<string, unknown>;
}
