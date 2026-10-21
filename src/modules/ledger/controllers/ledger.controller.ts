import { Controller, Get, Post, Param, Body, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiProperty } from '@nestjs/swagger';
import { IsNumber, IsNotEmpty, IsIn, Min } from 'class-validator';
import { LedgerService } from '../ledger.service';

export class PayoutRequestDto {
  @ApiProperty({ example: 50.0 })
  @IsNumber()
  @Min(0.01)
  @IsNotEmpty()
  amount!: number;

  @ApiProperty({ example: 'CRYPTO_USDT' })
  @IsIn(['LOCAL_BANK', 'SEPA', 'CRYPTO_USDT', 'PAYPAL'])
  @IsNotEmpty()
  destinationRail!: 'LOCAL_BANK' | 'SEPA' | 'CRYPTO_USDT' | 'PAYPAL';
}

@ApiTags('Ledger, Commission & Payouts')
@Controller('api/v1/ledger')
export class LedgerController {
  constructor(private readonly ledgerService: LedgerService) {}

  @Get('accounts/:accountCode/balance')
  @ApiOperation({
    summary: 'Get Ledger Account Balance',
    description: 'Returns real-time double-entry ledger balance and available payout funds for a creator or platform account.',
  })
  @ApiResponse({ status: 200, description: 'Account balance retrieved' })
  @ApiResponse({ status: 404, description: 'Account not found' })
  async getAccountBalance(@Param('accountCode') accountCode: string) {
    const account = await this.ledgerService.getAccountBalance(accountCode);
    return {
      success: true,
      data: {
        accountCode: account.accountCode,
        accountName: account.accountName,
        type: account.type,
        currency: account.currency,
        totalBalance: Number(account.balance),
        availableForPayout: Number(account.availableForPayout),
        updatedAt: account.updatedAt,
      },
    };
  }

  @Post('accounts/:accountCode/payouts')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Disburse Creator Payout',
    description: 'Disburses available wallet balance to creator external destination rail (SEPA, ACH, USDT, PayPal).',
  })
  async requestPayout(
    @Param('accountCode') accountCode: string,
    @Body() dto: PayoutRequestDto,
  ) {
    const result = await this.ledgerService.executePayout(
      '00000000-0000-0000-0000-000000000001',
      accountCode,
      dto.amount,
      dto.destinationRail,
    );

    return {
      success: true,
      data: result,
    };
  }
}
