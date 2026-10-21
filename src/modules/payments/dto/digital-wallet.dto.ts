import {
  IsString,
  IsNumber,
  IsPositive,
  IsOptional,
  IsIn,
  IsObject,
  IsUrl,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  DigitalWalletType,
  CurrencyCode,
} from '../../gateways/interfaces/payment-gateway-adapter.interface';

export class DigitalWalletDetailsDto {
  @ApiProperty({
    example: 'APPLE_PAY',
    enum: ['APPLE_PAY', 'GOOGLE_PAY'],
    description: 'Digital Wallet provider',
  })
  @IsIn(['APPLE_PAY', 'GOOGLE_PAY'])
  walletType!: DigitalWalletType;

  @ApiPropertyOptional({
    example: 'tok_1N4X... or pm_applepay_...',
    description: 'Tokenized payment credential from client Apple/Google Pay sheet',
  })
  @IsString()
  @IsOptional()
  token?: string;

  @ApiPropertyOptional({
    example: '{"version":"EC_v1","data":"...","signature":"...","header":{...}}',
    description: 'Raw or encrypted PKPaymentToken (Apple Pay) or PaymentData token (Google Pay)',
  })
  @IsOptional()
  paymentData?: string | Record<string, unknown>;

  @ApiPropertyOptional({
    example: 'AgAAAA... (CAVV / AAV cryptogram)',
    description: 'Online Payment Cryptogram (CAVV/AAV) for 3DS liability shift',
  })
  @IsString()
  @IsOptional()
  cryptogram?: string;

  @ApiPropertyOptional({
    example: '05',
    description: 'Electronic Commerce Indicator (ECI) for card network liability shift',
  })
  @IsString()
  @IsOptional()
  eci?: string;

  @ApiPropertyOptional({
    example: '4242',
    description: 'Last 4 digits of the Device PAN (DPAN)',
  })
  @IsString()
  @IsOptional()
  dpanLast4?: string;

  @ApiPropertyOptional({
    example: 'VISA',
    description: 'Card network (e.g. VISA, MASTERCARD, AMEX)',
  })
  @IsString()
  @IsOptional()
  network?: string;

  @ApiPropertyOptional({
    example: 'John Appleseed',
    description: 'Cardholder name from the wallet',
  })
  @IsString()
  @IsOptional()
  cardholderName?: string;

  @ApiPropertyOptional({
    example: { postalCode: '90210', country: 'US' },
    description: 'Billing contact address provided by wallet sheet',
  })
  @IsObject()
  @IsOptional()
  billingContact?: Record<string, string>;

  @ApiPropertyOptional({
    example: { street: '1 Infinite Loop', city: 'Cupertino', state: 'CA' },
    description: 'Shipping contact address provided by wallet sheet',
  })
  @IsObject()
  @IsOptional()
  shippingContact?: Record<string, string>;
}

export class ValidateApplePayMerchantDto {
  @ApiProperty({
    example: 'https://apple-pay-gateway.apple.com/paymentservices/startSession',
    description: 'Validation URL received from ApplePaySession.onvalidatemerchant',
  })
  @IsUrl({ protocols: ['https'], require_protocol: true })
  validationUrl!: string;

  @ApiPropertyOptional({
    example: 'HS Payment Services',
    description: 'Display name presented on Apple Pay payment sheet',
  })
  @IsString()
  @IsOptional()
  displayName?: string;

  @ApiPropertyOptional({
    example: 'web',
    enum: ['web', 'inApp'],
    description: 'Payment initiative context',
  })
  @IsIn(['web', 'inApp'])
  @IsOptional()
  initiative?: 'web' | 'inApp';

  @ApiPropertyOptional({
    example: 'checkout.example.com',
    description: 'Verified merchant domain associated with Apple Pay certificate',
  })
  @IsString()
  @IsOptional()
  initiativeContext?: string;
}

export class DigitalWalletChargeDto {
  @ApiProperty({ example: 'MA_GLOBAL_01', description: 'Merchant Account Identifier' })
  @IsString()
  merchantAccountCode!: string;

  @ApiProperty({ example: 49.99, description: 'Transaction amount' })
  @IsNumber()
  @IsPositive()
  amount!: number;

  @ApiProperty({ example: 'USD', description: 'ISO 4217 Currency (USD, EUR, GBP, etc.)' })
  @IsString()
  currency!: CurrencyCode;

  @ApiProperty({ example: 'TX-WALLET-20261021-001', description: 'Unique Transaction Reference' })
  @IsString()
  transactionReference!: string;

  @ApiProperty({ type: () => DigitalWalletDetailsDto })
  @ValidateNested()
  @Type(() => DigitalWalletDetailsDto)
  wallet!: DigitalWalletDetailsDto;

  @ApiPropertyOptional({ example: 'buyer@example.com' })
  @IsString()
  @IsOptional()
  customerEmail?: string;

  @ApiPropertyOptional({ example: 'CUST-WALLET-101' })
  @IsString()
  @IsOptional()
  customerReference?: string;

  @ApiPropertyOptional({ example: 'US', description: 'Billing country code' })
  @IsString()
  @IsOptional()
  billingCountry?: string;

  @ApiPropertyOptional({ example: 'One-Click Apple Pay / Google Pay Express Checkout' })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ example: { source: 'mobile_web' } })
  @IsObject()
  @IsOptional()
  metadata?: Record<string, unknown>;
}
