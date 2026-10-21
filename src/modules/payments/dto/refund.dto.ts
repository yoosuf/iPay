import {
  IsString,
  IsNumber,
  IsPositive,
  IsOptional,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CurrencyCode, PaymentStatus } from '../../gateways/interfaces/payment-gateway-adapter.interface';

export class CreateRefundDto {
  @ApiProperty({ example: 'TX-ORDER-100', description: 'Original payment transaction reference' })
  @IsString()
  transactionReference!: string;

  @ApiProperty({ example: 'REFUND-100-01', description: 'Unique refund reference identifier' })
  @IsString()
  refundReference!: string;

  @ApiPropertyOptional({
    example: 25.0,
    description: 'Amount to refund. If omitted, the full capturable balance is refunded.',
  })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  amount?: number;

  @ApiPropertyOptional({ example: 'Customer returned merchandise in good condition' })
  @IsOptional()
  @IsString()
  reason?: string;

  @ApiPropertyOptional({ description: 'Additional custom metadata' })
  @IsOptional()
  metadata?: Record<string, unknown>;
}

export class VoidAuthorizationDto {
  @ApiProperty({ example: 'TX-ORDER-100', description: 'Reference of uncaptured authorization to void' })
  @IsString()
  transactionReference!: string;

  @ApiPropertyOptional({ example: 'Customer cancelled before fulfillment' })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class RefundResponseDto {
  @ApiProperty({ example: 'REFUND-100-01' })
  refundReference!: string;

  @ApiProperty({ example: 'TX-ORDER-100' })
  transactionReference!: string;

  @ApiProperty({ example: 25.0 })
  amount!: number;

  @ApiProperty({ example: 'USD' })
  currency!: CurrencyCode;

  @ApiProperty({ enum: ['PENDING', 'SUCCESS', 'FAILED'], example: 'SUCCESS' })
  status!: 'PENDING' | 'SUCCESS' | 'FAILED';

  @ApiPropertyOptional({ example: 're_123456789' })
  gatewayRefundId?: string;

  @ApiProperty({
    enum: ['PARTIALLY_REFUNDED', 'REFUNDED'],
    example: 'PARTIALLY_REFUNDED',
    description: 'New status of original payment transaction',
  })
  newTransactionStatus!: PaymentStatus;

  @ApiProperty({ example: 75.0, description: 'Remaining balance available for future refunds' })
  remainingRefundableBalance!: number;

  @ApiProperty({ example: '2026-10-21T20:30:00.000Z' })
  createdAt!: Date;
}
