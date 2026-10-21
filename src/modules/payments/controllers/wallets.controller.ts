import {
  Controller,
  Post,
  Get,
  Body,
  Query,
  Headers,
  HttpCode,
  HttpStatus,
  UseInterceptors,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiHeader, ApiQuery } from '@nestjs/swagger';
import { WalletsService } from '../services/wallets.service';
import {
  ValidateApplePayMerchantDto,
  DigitalWalletChargeDto,
} from '../dto/digital-wallet.dto';
import { IdempotencyInterceptor } from '../../../common/interceptors/idempotency.interceptor';

@ApiTags('Digital Wallets (Apple Pay & Google Pay)')
@Controller('api/v1/payments/wallets')
@UseInterceptors(IdempotencyInterceptor)
export class WalletsController {
  constructor(private readonly walletsService: WalletsService) {}

  @Post('apple-pay/validate-merchant')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Validate Apple Pay Merchant Session',
    description:
      'Completes Apple Pay merchant session validation by communicating with Apple validation servers using merchant identity certificate (mTLS).',
  })
  @ApiResponse({ status: 200, description: 'Apple Pay merchant session established' })
  @ApiResponse({ status: 400, description: 'Invalid validation URL or untrusted domain' })
  async validateApplePayMerchant(@Body() dto: ValidateApplePayMerchantDto) {
    const session = await this.walletsService.validateApplePayMerchant(dto);
    return {
      success: true,
      data: session,
    };
  }

  @Get('apple-pay/config')
  @ApiOperation({
    summary: 'Retrieve Apple Pay SDK Configuration',
    description:
      'Provides the client-side configuration parameters required to initialize ApplePaySession on Safari / iOS web and mobile apps.',
  })
  @ApiQuery({ name: 'merchantAccountCode', required: false, description: 'Merchant account scope' })
  @ApiResponse({ status: 200, description: 'Apple Pay configuration returned' })
  async getApplePayConfig(@Query('merchantAccountCode') merchantAccountCode?: string) {
    const config = await this.walletsService.getApplePayConfig(merchantAccountCode);
    return {
      success: true,
      data: config,
    };
  }

  @Get('google-pay/config')
  @ApiOperation({
    summary: 'Retrieve Google Pay SDK Configuration',
    description:
      'Returns tokenization specification, merchant ID, supported networks, and authentication methods for Google Pay PaymentsClient.',
  })
  @ApiQuery({ name: 'merchantAccountCode', required: false, description: 'Merchant account scope' })
  @ApiResponse({ status: 200, description: 'Google Pay configuration returned' })
  async getGooglePayConfig(@Query('merchantAccountCode') merchantAccountCode?: string) {
    const config = await this.walletsService.getGooglePayConfig(merchantAccountCode);
    return {
      success: true,
      data: config,
    };
  }

  @Post('charge')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Charge Apple Pay or Google Pay Digital Wallet',
    description:
      'Executes a payment using Apple Pay or Google Pay tokenized credentials with multi-acquirer smart routing and real-time cascading fallbacks.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    description: 'Unique UUID v4 to guarantee atomic idempotency and prevent double-charging',
    required: false,
  })
  @ApiResponse({ status: 200, description: 'Digital wallet transaction captured or cascaded' })
  @ApiResponse({ status: 400, description: 'Invalid wallet token or parameters' })
  async chargeWallet(
    @Body() dto: DigitalWalletChargeDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    const result = await this.walletsService.chargeDigitalWallet(dto, idempotencyKey);
    return {
      success: result.success,
      data: result,
    };
  }
}
