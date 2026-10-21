export enum NormalizedErrorCode {
  CARD_DECLINED = 'CARD_DECLINED',
  DO_NOT_HONOR = 'DO_NOT_HONOR',
  INSUFFICIENT_FUNDS = 'INSUFFICIENT_FUNDS',
  EXPIRED_CARD = 'EXPIRED_CARD',
  INVALID_CARD_NUMBER = 'INVALID_CARD_NUMBER',
  INVALID_CVV = 'INVALID_CVV',
  TRANSACTION_LIMIT_EXCEEDED = 'TRANSACTION_LIMIT_EXCEEDED',
  GATEWAY_TIMEOUT = 'GATEWAY_TIMEOUT',
  GATEWAY_UNAVAILABLE = 'GATEWAY_UNAVAILABLE',
  FRAUD_SUSPECTED = 'FRAUD_SUSPECTED',
  TERMINAL_UNREACHABLE = 'TERMINAL_UNREACHABLE',
  TERMINAL_BUSY = 'TERMINAL_BUSY',
  AUTHENTICATION_REQUIRED = 'AUTHENTICATION_REQUIRED',
  DUPLICATE_TRANSACTION = 'DUPLICATE_TRANSACTION',
  CONFIGURATION_ERROR = 'CONFIGURATION_ERROR',
  UNKNOWN_ERROR = 'UNKNOWN_ERROR',
}

export type PaymentChannel = 
  | 'CARD_PRESENT' 
  | 'WEB_PAY' 
  | 'TOKEN_PAY' 
  | 'QR' 
  | 'APM_INSTANT' 
  | 'CRYPTO';

export type PaymentStatus = 
  | 'INITIATED' 
  | 'PENDING' 
  | 'AUTHORIZED' 
  | 'CAPTURED' 
  | 'DECLINED' 
  | 'FAILED' 
  | 'VOIDED' 
  | 'PARTIALLY_REFUNDED' 
  | 'REFUNDED';

export interface GatewayCredentials {
  apiKey?: string;
  apiSecret?: string;
  merchantId?: string;
  subAccountId?: string;
  terminalId?: string;
  webhookSecret?: string;
  isSandbox?: boolean;
  extraConfig?: Record<string, string>;
}

export interface GatewayBaseRequest {
  credentials?: GatewayCredentials;
  transactionReference: string;
  amount: number;
  currency: string;
  idempotencyKey?: string;
  metadata?: Record<string, unknown>;
}

export interface CardDetailsInput {
  cardNumber?: string;
  bin?: string;
  last4?: string;
  expMonth?: string;
  expYear?: string;
  cvv?: string;
  cardholderName?: string;
  encryptedToken?: string;
}

export interface GatewaySaleRequest extends GatewayBaseRequest {
  merchantAccountCode?: string;
  channel: PaymentChannel;
  paymentToken?: string;
  cardDetails?: CardDetailsInput;
  terminalSerialNumber?: string;
  customerEmail?: string;
  customerReference?: string;
  customerIp?: string;
  billingCountry?: string;
}

export interface GatewayPaymentResult {
  success: boolean;
  status: 'CAPTURED' | 'AUTHORIZED' | 'PENDING' | 'DECLINED' | 'ERROR';
  gatewayTransactionId?: string;
  gatewayAuthCode?: string;
  rawResponseCode?: string;
  rawResponseMessage?: string;
  normalizedErrorCode?: NormalizedErrorCode;
  normalizedErrorMessage?: string;
  isCascadable?: boolean;
  cardDetails?: {
    brand: string;
    last4: string;
    expMonth?: string;
    expYear?: string;
  };
  checkoutUrl?: string;
  depositDetails?: {
    addressOrPixKey?: string;
    qrCodeUrl?: string;
    expiresAt?: Date;
  };
  rawPayload?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export interface GatewayRefundRequest extends GatewayBaseRequest {
  originalGatewayTransactionId: string;
  refundReference: string;
  reason?: string;
}

export interface GatewayRefundResult {
  success: boolean;
  gatewayRefundId?: string;
  status: 'SUCCESS' | 'PENDING' | 'FAILED';
  normalizedErrorCode?: NormalizedErrorCode;
  normalizedErrorMessage?: string;
  rawPayload?: Record<string, unknown>;
}

export interface IPaymentGatewayAdapter {
  readonly gatewayCode: string;
  sale(request: GatewaySaleRequest): Promise<GatewayPaymentResult>;
  refund(request: GatewayRefundRequest): Promise<GatewayRefundResult>;
  tokenize?(request: GatewayBaseRequest & { cardDetails: CardDetailsInput }): Promise<GatewayPaymentResult>;
  verifyWebhook?(headers: Record<string, string>, rawBody: Buffer, secret: string): boolean;
}
