import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Headers,
  HttpCode,
  HttpStatus,
  UseInterceptors,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiHeader, ApiParam } from '@nestjs/swagger';
import { RefundsService } from '../services/refunds.service';
import {
  CreateRefundDto,
  RefundResponseDto,
  VoidAuthorizationDto,
} from '../dto/refund.dto';
import { IdempotencyInterceptor } from '../../../common/interceptors/idempotency.interceptor';

@ApiTags('Refunds & Voids')
@Controller('api/v1/payments')
export class RefundsController {
  constructor(private readonly refundsService: RefundsService) {}

  @Post('refunds')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(IdempotencyInterceptor)
  @ApiOperation({
    summary: 'Process Full or Partial Refund',
    description:
      'Refunds all or part of a previously CAPTURED or PARTIALLY_REFUNDED transaction. Enforces mathematical over-refund concurrency guards.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    description: 'Unique UUID v4 to guarantee atomic idempotency and prevent double-refunding',
    required: false,
  })
  @ApiResponse({
    status: 200,
    description: 'Refund successfully executed',
    type: RefundResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Original transaction not found' })
  @ApiResponse({ status: 422, description: 'Over-refund prevented or acquirer rejected' })
  async createRefund(
    @Body() dto: CreateRefundDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    const res = await this.refundsService.processRefund(dto, idempotencyKey);
    return {
      success: true,
      data: res,
    };
  }

  @Get('refunds/:refundReference')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Retrieve Refund Details',
    description: 'Fetches details of a previously executed refund by its unique refund reference.',
  })
  @ApiParam({ name: 'refundReference', example: 'REFUND-100-01' })
  @ApiResponse({ status: 200, type: RefundResponseDto })
  @ApiResponse({ status: 404, description: 'Refund not found' })
  async getRefund(@Param('refundReference') refundReference: string) {
    const res = await this.refundsService.getRefund(refundReference);
    return {
      success: true,
      data: res,
    };
  }

  @Post('void')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(IdempotencyInterceptor)
  @ApiOperation({
    summary: 'Void Uncaptured Authorization',
    description: 'Cancels an existing pre-authorized transaction (in AUTHORIZED state) before settlement.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    description: 'Unique UUID v4 to prevent duplicate void requests',
    required: false,
  })
  @ApiResponse({ status: 200, description: 'Authorization voided' })
  @ApiResponse({ status: 400, description: 'Cannot void non-authorized transactions' })
  @ApiResponse({ status: 404, description: 'Transaction not found' })
  async voidAuthorization(
    @Body() dto: VoidAuthorizationDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    const res = await this.refundsService.voidAuthorization(dto, idempotencyKey);
    return {
      success: res.success,
      message: res.message,
    };
  }
}
