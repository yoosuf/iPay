import {
  Controller,
  Post,
  Get,
  Delete,
  Body,
  Param,
  HttpCode,
  HttpStatus,
  UseInterceptors,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiParam } from '@nestjs/swagger';
import { GatewayConfigService } from '../services/gateway-config.service';
import {
  UpsertGatewayConfigDto,
  MaskedGatewayConfigResponseDto,
} from '../dto/gateway-config.dto';
import { IdempotencyInterceptor } from '../../../common/interceptors/idempotency.interceptor';

@ApiTags('Gateway Providers & Credentials (DB Level)')
@Controller('api/v1/gateways/configs')
@UseInterceptors(IdempotencyInterceptor)
export class GatewayConfigsController {
  constructor(private readonly gatewayConfigService: GatewayConfigService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Configure Gateway Provider Credentials (Encrypted at Rest)',
    description:
      'Stores and encrypts gateway API keys, merchant IDs, Apple Pay certs, and Google Pay secrets in PostgreSQL using AES-256-GCM. Replaces .env variables.',
  })
  @ApiResponse({ status: 200, description: 'Credentials successfully encrypted and saved in DB' })
  async upsertConfig(
    @Body() dto: UpsertGatewayConfigDto,
  ): Promise<{ success: boolean; data: MaskedGatewayConfigResponseDto }> {
    const data = await this.gatewayConfigService.upsertConfig(dto);
    return {
      success: true,
      data,
    };
  }

  @Get(':merchantCode')
  @ApiOperation({
    summary: 'List Configured Gateway Providers for Merchant',
    description: 'Returns all active provider configurations with secrets masked/redacted.',
  })
  @ApiParam({ name: 'merchantCode', example: 'MA_GLOBAL_01' })
  @ApiResponse({ status: 200, description: 'List of provider configs' })
  async listConfigs(
    @Param('merchantCode') merchantCode: string,
  ): Promise<{ success: boolean; data: MaskedGatewayConfigResponseDto[] }> {
    const data = await this.gatewayConfigService.listMerchantConfigs(merchantCode);
    return {
      success: true,
      data,
    };
  }

  @Get(':merchantCode/:gatewayCode/public')
  @ApiOperation({
    summary: 'Retrieve Public Safe Configuration',
    description: 'Returns non-sensitive configuration for client-side SDKs (e.g. Google Pay / Apple Pay / Stripe Elements).',
  })
  @ApiParam({ name: 'merchantCode', example: 'MA_GLOBAL_01' })
  @ApiParam({ name: 'gatewayCode', example: 'GOOGLE_PAY' })
  async getPublicConfig(
    @Param('merchantCode') merchantCode: string,
    @Param('gatewayCode') gatewayCode: string,
  ) {
    const data = await this.gatewayConfigService.getPublicConfig(merchantCode, gatewayCode);
    return {
      success: true,
      data,
    };
  }

  @Delete(':merchantCode/:gatewayCode')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Disable Gateway Provider for Merchant',
    description: 'Marks provider configuration as disabled in PostgreSQL.',
  })
  async disableConfig(
    @Param('merchantCode') merchantCode: string,
    @Param('gatewayCode') gatewayCode: string,
  ) {
    await this.gatewayConfigService.disableConfig(merchantCode, gatewayCode);
  }
}
