import {
  Controller,
  Post,
  Body,
  Headers,
  BadRequestException,
  HttpCode,
  HttpStatus,
  UseInterceptors,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiHeader } from '@nestjs/swagger';
import { CreateChargeDto } from '../dto/create-charge.dto';
import { CascadingOrchestratorService } from '../../routing/cascading-orchestrator.service';
import { IdempotencyInterceptor } from '../../../common/interceptors/idempotency.interceptor';

@ApiTags('Payments & Smart Routing')
@Controller('api/v1/payments')
@UseInterceptors(IdempotencyInterceptor)
export class ChargesController {
  constructor(
    private readonly cascadingOrchestrator: CascadingOrchestratorService,
  ) {}

  @Post('charges')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Universal Smart Payment Charge',
    description:
      'Processes a payment with intelligent BIN domestic routing, acquirer circuit breakers, and automatic real-time cascading fallbacks. Never blocks on soft declines.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    description: 'Unique UUID v4 to guarantee atomic idempotency and prevent double-charging',
    required: false,
  })
  @ApiResponse({ status: 200, description: 'Transaction successfully processed or cascaded' })
  @ApiResponse({ status: 400, description: 'Invalid request or missing parameters' })
  @ApiResponse({ status: 422, description: 'Permanent hard decline (e.g. invalid card)' })
  async createCharge(
    @Body() dto: CreateChargeDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    if (!dto.transactionReference) {
      throw new BadRequestException('transactionReference is required');
    }

    const result = await this.cascadingOrchestrator.executeCharge({
      merchantAccountCode: dto.merchantAccountCode,
      transactionReference: dto.transactionReference,
      amount: dto.amount,
      currency: dto.currency,
      channel: dto.channel,
      paymentToken: dto.paymentToken,
      cardDetails: dto.cardDetails,
      digitalWallet: dto.digitalWallet,
      customerEmail: dto.customerEmail,
      customerReference: dto.customerReference,
      billingCountry: dto.billingCountry,
      metadata: dto.metadata,
      idempotencyKey,
    });

    return {
      success: result.success,
      data: result,
    };
  }
}
