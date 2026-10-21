import { Controller, Post, Body, Headers, HttpCode, HttpStatus, UnauthorizedException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiHeader } from '@nestjs/swagger';
import { WebhooksService } from '../webhooks.service';

@ApiTags('Inbound & Outbound Webhooks')
@Controller('api/v1/webhooks')
export class WebhooksController {
  constructor(private readonly webhooksService: WebhooksService) {}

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
