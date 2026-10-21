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
  | 'CRYPTO'
  | 'DIGITAL_WALLET';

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
  currency: CurrencyCode;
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

export type DigitalWalletType = 'APPLE_PAY' | 'GOOGLE_PAY';

export interface DigitalWalletInput {
  walletType: DigitalWalletType;
  token?: string; // Token from PSP or wallet sheet (e.g. pm_xxx, tok_xxx)
  paymentData?: Record<string, unknown> | string; // Encrypted PKPaymentToken or Google Pay token JSON
  cryptogram?: string; // 3D Secure / Online Payment Cryptogram (CAVV/AAV)
  eci?: string; // Electronic Commerce Indicator (e.g. '05', '07')
  dpanLast4?: string; // Device PAN last 4 digits
  network?: CardBrand | string; // VISA, MASTERCARD, AMEX
  cardholderName?: string;
  billingContact?: Record<string, string>;
  shippingContact?: Record<string, string>;
}

export interface GatewaySaleRequest extends GatewayBaseRequest {
  merchantAccountCode?: string;
  channel: PaymentChannel;
  paymentToken?: string;
  cardDetails?: CardDetailsInput;
  digitalWallet?: DigitalWalletInput;
  terminalSerialNumber?: string;
  customerEmail?: string;
  customerReference?: string;
  customerIp?: string;
  billingCountry?: string;
}

export type CardBrand =
  | 'VISA'
  | 'MASTERCARD'
  | 'AMEX'
  | 'DISCOVER'
  | 'JCB'
  | 'DINERS'
  | 'UNIONPAY'
  | 'UNKNOWN';

export type KnownGatewayCode =
  | 'STRIPE'
  | 'PAYPAL'
  | 'CHECKOUT'
  | 'NUVEI'
  | 'CCBILL'
  | 'PIX'
  | 'CRYPTO'
  | 'MOCK';

export type GatewayCode = KnownGatewayCode | (string & {});

export type KnownCurrency =
  | 'USD'
  | 'EUR'
  | 'GBP'
  | 'CAD'
  | 'AUD'
  | 'JPY'
  | 'BRL'
  | 'USDT'
  | 'USDC';

export type CurrencyCode = KnownCurrency | (string & {});

export interface CardSummary {
  brand: CardBrand | string;
  last4: string;
  expMonth?: string;
  expYear?: string;
  isDigitalWallet?: boolean;
  walletType?: DigitalWalletType;
}

export interface DepositDetails {
  addressOrPixKey?: string;
  qrCodeUrl?: string;
  expiresAt?: Date;
}

export interface GatewayPaymentCaptured {
  success: true;
  status: 'CAPTURED' | 'AUTHORIZED';
  gatewayTransactionId: string;
  gatewayAuthCode?: string;
  rawResponseCode?: string;
  rawResponseMessage?: string;
  cardDetails?: CardSummary;
  checkoutUrl?: string;
  depositDetails?: DepositDetails;
  rawPayload?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  normalizedErrorCode?: never;
  normalizedErrorMessage?: never;
  isCascadable?: never;
}

export interface GatewayPaymentDeclined {
  success: false;
  status: 'DECLINED';
  normalizedErrorCode: NormalizedErrorCode;
  normalizedErrorMessage: string;
  isCascadable: boolean;
  gatewayTransactionId?: string;
  gatewayAuthCode?: string;
  rawResponseCode?: string;
  rawResponseMessage?: string;
  cardDetails?: CardSummary;
  checkoutUrl?: string;
  depositDetails?: DepositDetails;
  rawPayload?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export interface GatewayPaymentPending {
  success: true;
  status: 'PENDING';
  gatewayTransactionId?: string;
  gatewayAuthCode?: string;
  checkoutUrl?: string;
  depositDetails?: DepositDetails;
  rawResponseCode?: string;
  rawResponseMessage?: string;
  cardDetails?: CardSummary;
  rawPayload?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  normalizedErrorCode?: never;
  normalizedErrorMessage?: never;
  isCascadable?: never;
}

export interface GatewayPaymentError {
  success: false;
  status: 'ERROR';
  normalizedErrorCode: NormalizedErrorCode;
  normalizedErrorMessage: string;
  isCascadable?: boolean;
  gatewayTransactionId?: string;
  gatewayAuthCode?: string;
  rawResponseCode?: string;
  rawResponseMessage?: string;
  cardDetails?: CardSummary;
  checkoutUrl?: string;
  depositDetails?: DepositDetails;
  rawPayload?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export type GatewayPaymentResult =
  | GatewayPaymentCaptured
  | GatewayPaymentDeclined
  | GatewayPaymentPending
  | GatewayPaymentError;

export interface GatewayRefundRequest extends GatewayBaseRequest {
  originalGatewayTransactionId: string;
  refundReference: string;
  reason?: string;
}

export interface GatewayRefundSuccess {
  success: true;
  status: 'SUCCESS';
  gatewayRefundId: string;
  rawPayload?: Record<string, unknown>;
  normalizedErrorCode?: never;
  normalizedErrorMessage?: never;
}

export interface GatewayRefundPending {
  success: true;
  status: 'PENDING';
  gatewayRefundId?: string;
  rawPayload?: Record<string, unknown>;
  normalizedErrorCode?: never;
  normalizedErrorMessage?: never;
}

export interface GatewayRefundFailed {
  success: false;
  status: 'FAILED';
  gatewayRefundId?: string;
  normalizedErrorCode?: NormalizedErrorCode;
  normalizedErrorMessage?: string;
  rawPayload?: Record<string, unknown>;
}

export type GatewayRefundResult =
  | GatewayRefundSuccess
  | GatewayRefundPending
  | GatewayRefundFailed;

export interface IPaymentGatewayAdapter {
  readonly gatewayCode: GatewayCode;
  sale(request: GatewaySaleRequest): Promise<GatewayPaymentResult>;
  refund(request: GatewayRefundRequest): Promise<GatewayRefundResult>;
  tokenize?(request: GatewayBaseRequest & { cardDetails: CardDetailsInput }): Promise<GatewayPaymentResult>;
  verifyWebhook?(headers: Record<string, string>, rawBody: Buffer, secret: string): boolean;
}
