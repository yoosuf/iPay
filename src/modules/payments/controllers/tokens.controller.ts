import {
  Controller,
  Post,
  Get,
  Delete,
  Body,
  Param,
  Headers,
  HttpCode,
  HttpStatus,
  UseInterceptors,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiHeader, ApiParam } from '@nestjs/swagger';
import { TokensService } from '../services/tokens.service';
import {
  RegisterTokenDto,
  ChargeTokenDto,
  StoredPaymentMethodResponseDto,
} from '../dto/tokenization.dto';
import { IdempotencyInterceptor } from '../../../common/interceptors/idempotency.interceptor';

@ApiTags('Payment Method Tokenization & 1-Click Pay')
@Controller('api/v1/payments/tokens')
export class TokensController {
  constructor(private readonly tokensService: TokensService) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Register & Tokenize Customer Payment Method',
    description:
      'Tokenizes a credit/debit card for 1-click checkout and recurring billing (PCI-DSS SAQ-A compliant; raw PAN is never stored).',
  })
  @ApiResponse({
    status: 201,
    description: 'Payment method successfully tokenized',
    type: StoredPaymentMethodResponseDto,
  })
  async registerToken(@Body() dto: RegisterTokenDto) {
    const res = await this.tokensService.registerPaymentMethod(dto);
    return {
      success: true,
      data: res,
    };
  }

  @Post('sale')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(IdempotencyInterceptor)
  @ApiOperation({
    summary: 'Charge Stored Payment Token',
    description: 'Executes a zero-friction payment using a previously registered customer payment token.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    description: 'Unique UUID v4 to prevent duplicate charges',
    required: false,
  })
  @ApiResponse({ status: 200, description: 'Token charged successfully' })
  async chargeToken(
    @Body() dto: ChargeTokenDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    const res = await this.tokensService.chargeToken(dto, idempotencyKey);
    return {
      success: res.success,
      data: res,
    };
  }

  @Get('customer/:customerReference')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'List Saved Payment Methods for Customer',
    description: 'Retrieves all non-revoked stored tokens and masked card summaries for a customer reference.',
  })
  @ApiParam({ name: 'customerReference', example: 'cust_987654321' })
  @ApiResponse({ status: 200, type: [StoredPaymentMethodResponseDto] })
  async listCustomerTokens(@Param('customerReference') customerReference: string) {
    const list = await this.tokensService.listCustomerPaymentMethods(customerReference);
    return {
      success: true,
      data: list,
    };
  }

  @Delete(':tokenId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Revoke Stored Payment Method',
    description: 'Permanently deletes a stored payment token.',
  })
  @ApiParam({ name: 'tokenId', example: 'f81d4fae-7dec-11d0-a765-00a0c91e6bf6' })
  @ApiResponse({ status: 200, description: 'Token revoked' })
  async revokeToken(@Param('tokenId') tokenId: string) {
    await this.tokensService.revokePaymentMethod(tokenId);
    return {
      success: true,
      message: `Payment method ${tokenId} successfully revoked`,
    };
  }
}
