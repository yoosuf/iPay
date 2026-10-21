import {
  Controller,
  Post,
  Body,
  Headers,
  Param,
  Req,
  HttpCode,
  HttpStatus,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiHeader, ApiParam } from '@nestjs/swagger';
import { Request } from 'express';
import { WebhooksService } from '../webhooks.service';

@ApiTags('Inbound & Outbound Webhooks')
@Controller('api/v1/webhooks')
export class WebhooksController {
  constructor(private readonly webhooksService: WebhooksService) {}

  @Post(':gatewayCode')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Receive Inbound Payment Gateway Webhook',
    description:
      'Ingests asynchronous events from external acquirers (Stripe, Till, Checkout, Nuvei, CCBill, Pix). Performs raw HMAC signature validation, deduplication, and transaction state synchronization.',
  })
  @ApiParam({ name: 'gatewayCode', example: 'STRIPE', description: 'Acquirer gateway code' })
  @ApiResponse({ status: 200, description: 'Webhook event received and acknowledged' })
  @ApiResponse({ status: 401, description: 'Invalid HMAC signature or timestamp drift' })
  async handleGatewayWebhook(
    @Param('gatewayCode') gatewayCode: string,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Body() body: Record<string, any>,
    @Req() req: Request & { rawBody?: Buffer },
  ) {
    const rawPayload = req.rawBody || JSON.stringify(body);
    const result = await this.webhooksService.processInboundWebhook(
      gatewayCode,
      headers,
      body,
      rawPayload,
    );

    return {
      success: true,
      data: result,
    };
  }

  @Post('inbound/test-verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Test PSP Webhook HMAC Signature',
    description: 'Validates raw payload HMAC cryptographic signature against a shared webhook signing secret.',
  })
  @ApiHeader({ name: 'X-Webhook-Signature', description: 'Hex HMAC signature', required: true })
  async verifyWebhook(
    @Body() body: Record<string, unknown>,
    @Headers('x-webhook-signature') signature: string,
  ) {
    if (!signature) {
      throw new UnauthorizedException('Missing X-Webhook-Signature header');
    }

    const secret = process.env.WEBHOOK_SIGNING_SECRET || 'test_webhook_secret_key_123';
    const payloadStr = JSON.stringify(body);
    const isValid = this.webhooksService.verifyHmacSignature(payloadStr, signature, secret);

    return {
      success: isValid,
      message: 'Cryptographic HMAC signature verified successfully',
    };
  }
}
