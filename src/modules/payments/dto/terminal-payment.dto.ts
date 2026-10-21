import { IsString, IsNumber, IsPositive, IsOptional } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CurrencyCode } from '../../gateways/interfaces/payment-gateway-adapter.interface';

export class PairTerminalDto {
  @ApiProperty({ example: 'MA_GLOBAL_01', description: 'Merchant Account Identifier' })
  @IsString()
  merchantAccountCode!: string;

  @ApiProperty({ example: 'TERM-SN-998821', description: 'Physical Terminal Serial Number' })
  @IsString()
  terminalSerialNumber!: string;

  @ApiPropertyOptional({ example: '123456', description: 'One-time terminal pairing code displayed on screen' })
  @IsString()
  @IsOptional()
  pairingCode?: string;

  @ApiPropertyOptional({ example: 'Pax A920 Pro', description: 'Hardware Model' })
  @IsString()
  @IsOptional()
  model?: string;
}

export class TerminalSaleDto {
  @ApiProperty({ example: 'MA_GLOBAL_01', description: 'Merchant Account Identifier' })
  @IsString()
  merchantAccountCode!: string;

  @ApiProperty({ example: 'TERM-SN-998821', description: 'Terminal to push payment prompt to' })
  @IsString()
  terminalSerialNumber!: string;

  @ApiProperty({ example: 'TX-POS-20261021-001', description: 'Unique Transaction Reference' })
  @IsString()
  transactionReference!: string;

  @ApiProperty({ example: 45.0, description: 'Transaction amount' })
  @IsNumber()
  @IsPositive()
  amount!: number;

  @ApiProperty({ example: 'USD', description: 'ISO 4217 Currency' })
  @IsString()
  currency!: CurrencyCode;

  @ApiPropertyOptional({ example: 'In-store Retail Purchase' })
  @IsString()
  @IsOptional()
  description?: string;
}

export class CancelTerminalSaleDto {
  @ApiProperty({ example: 'MA_GLOBAL_01' })
  @IsString()
  merchantAccountCode!: string;

  @ApiProperty({ example: 'TERM-SN-998821' })
  @IsString()
  terminalSerialNumber!: string;

  @ApiProperty({ example: 'TX-POS-20261021-001' })
  @IsString()
  transactionReference!: string;
}
