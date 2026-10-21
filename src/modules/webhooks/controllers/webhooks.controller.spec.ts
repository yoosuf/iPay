import { WebhooksController } from './webhooks.controller';
import { WebhooksService } from '../webhooks.service';

describe('WebhooksController', () => {
  let controller: WebhooksController;
  let mockService: jest.Mocked<Partial<WebhooksService>>;

  beforeEach(() => {
    mockService = {
      processInboundWebhook: jest.fn().mockResolvedValue({
        received: true,
        gatewayCode: 'STRIPE',
        eventId: 'evt_123',
        statusUpdated: true,
        newStatus: 'CAPTURED',
      }),
      verifyHmacSignature: jest.fn().mockReturnValue(true),
    };

    controller = new WebhooksController(mockService as WebhooksService);
  });

  it('POST /:gatewayCode should process inbound webhook', async () => {
    const res = await controller.handleGatewayWebhook(
      'STRIPE',
      { 'stripe-signature': 't=123,v1=sig' },
      { id: 'evt_123', type: 'payment_intent.succeeded' },
      {} as any,
    );

    expect(res.success).toBe(true);
    expect(res.data.gatewayCode).toBe('STRIPE');
    expect(mockService.processInboundWebhook).toHaveBeenCalled();
  });

  it('POST /inbound/test-verify should test signature verification', async () => {
    const res = await controller.verifyWebhook(
      { hello: 'world' },
      'sig_hex_123',
    );

    expect(res.success).toBe(true);
    expect(mockService.verifyHmacSignature).toHaveBeenCalled();
  });
});
