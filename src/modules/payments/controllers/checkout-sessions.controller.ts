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
import { CheckoutSessionsService } from '../services/checkout-sessions.service';
import {
  CreateCheckoutSessionDto,
  CheckoutSessionResponseDto,
} from '../dto/checkout-session.dto';
import { IdempotencyInterceptor } from '../../../common/interceptors/idempotency.interceptor';

@ApiTags('Hosted Checkout & Payment Pages')
@Controller('api/v1/checkout/sessions')
export class CheckoutSessionsController {
  constructor(private readonly checkoutService: CheckoutSessionsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(IdempotencyInterceptor)
  @ApiOperation({
    summary: 'Create Ephemeral Hosted Checkout Session',
    description:
      'Creates a PCI-DSS SAQ-A compliant hosted checkout session URL. Supports credit/debit cards, Apple Pay, Google Pay, Pix, and Crypto.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    description: 'Unique UUID v4 to prevent duplicate session creation',
    required: false,
  })
  @ApiResponse({
    status: 201,
    description: 'Session created successfully',
    type: CheckoutSessionResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid session payload or missing URLs' })
  async createSession(
    @Body() dto: CreateCheckoutSessionDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    const session = await this.checkoutService.createSession(dto);
    return {
      success: true,
      data: session,
    };
  }

  @Get(':sessionId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Retrieve Checkout Session Details',
    description: 'Returns the current status, line items, and payment status of a checkout session.',
  })
  @ApiParam({ name: 'sessionId', example: 'cs_live_98a76bc45d2e' })
  @ApiResponse({
    status: 200,
    description: 'Session retrieved',
    type: CheckoutSessionResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Session not found or expired' })
  async getSession(@Param('sessionId') sessionId: string) {
    const session = await this.checkoutService.getSession(sessionId);
    return {
      success: true,
      data: session,
    };
  }

  @Post(':sessionId/expire')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Expire Active Checkout Session',
    description: 'Immediately terminates an open session so no further payment attempts can be made.',
  })
  @ApiParam({ name: 'sessionId', example: 'cs_live_98a76bc45d2e' })
  @ApiResponse({
    status: 200,
    description: 'Session expired',
    type: CheckoutSessionResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Cannot expire a completed session' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  async expireSession(@Param('sessionId') sessionId: string) {
    const session = await this.checkoutService.expireSession(sessionId);
    return {
      success: true,
      data: session,
    };
  }
}
