import { Module } from '@nestjs/common';
import { WebhooksService } from './webhooks.service';
import { WebhookDispatchListener } from './listeners/webhook-dispatch.listener';
import { WebhooksController } from './controllers/webhooks.controller';

@Module({
  controllers: [WebhooksController],
  providers: [WebhooksService, WebhookDispatchListener],
  exports: [WebhooksService],
})
export class WebhooksModule {}
