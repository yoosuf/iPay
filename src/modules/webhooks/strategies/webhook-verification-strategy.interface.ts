export interface WebhookVerificationContext {
  gatewayCode: string;
  headers: Record<string, string | string[] | undefined>;
  rawPayload: Buffer | string;
  secret: string;
}

export interface IWebhookVerificationStrategy {
  readonly gatewayCode: string;
  supports(gatewayCode: string): boolean;
  verify(context: WebhookVerificationContext): boolean;
}
