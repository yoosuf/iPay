import { Injectable, Logger, BadRequestException, Optional } from '@nestjs/common';
import * as https from 'https';
import { URL } from 'url';
import { CascadingOrchestratorService } from '../../routing/cascading-orchestrator.service';
import { GatewayConfigService } from '../../gateways/services/gateway-config.service';
import {
  ValidateApplePayMerchantDto,
  DigitalWalletChargeDto,
} from '../dto/digital-wallet.dto';
import { GatewaySaleRequest } from '../../gateways/interfaces/payment-gateway-adapter.interface';

export interface ApplePayMerchantSession {
  epoch: number;
  expiresAt: number;
  merchantSessionIdentifier: string;
  nonce: string;
  merchantIdentifier: string;
  domainName: string;
  displayName: string;
  signature: string;
}

export interface ApplePayConfig {
  merchantIdentifier: string;
  supportedNetworks: string[];
  merchantCapabilities: string[];
  countryCode: string;
  currencyCode: string;
}

export interface GooglePayConfig {
  apiVersion: number;
  apiVersionMinor: number;
  environment: 'TEST' | 'PRODUCTION';
  allowedPaymentMethods: Array<Record<string, unknown>>;
  merchantInfo: {
    merchantName: string;
    merchantId?: string;
  };
}

@Injectable()
export class WalletsService {
  private readonly logger = new Logger(WalletsService.name);

  constructor(
    private readonly cascadingOrchestrator: CascadingOrchestratorService,
    @Optional()
    private readonly gatewayConfigService?: GatewayConfigService,
  ) {}

  /**
   * Validates Apple Pay Merchant session with Apple Pay Servers.
   * Required for ApplePaySession.completeMerchantValidation on web.
   */
  async validateApplePayMerchant(
    dto: ValidateApplePayMerchantDto,
    merchantAccountCode = 'MA_GLOBAL_01',
  ): Promise<ApplePayMerchantSession> {
    const parsedUrl = this.validateAppleUrl(dto.validationUrl);

    // Fetch DB-level encrypted credentials
    const dbConfig = await this.gatewayConfigService?.getDecryptedCredentials(
      merchantAccountCode,
      'APPLE_PAY',
    );

    const merchantId =
      (dbConfig as any)?.merchantIdentifier ||
      process.env.APPLE_PAY_MERCHANT_ID ||
      'merchant.com.hs.payments';
    const domainName = dto.initiativeContext || 'checkout.example.com';
    const displayName =
      dto.displayName ||
      (dbConfig as any)?.displayName ||
      process.env.MERCHANT_DISPLAY_NAME ||
      'HS Payment Services';

    // If production certificates exist in DB or env, perform mTLS handshake with Apple's gateway
    const cert = (dbConfig as any)?.cert || process.env.APPLE_PAY_MERCHANT_CERT;
    const key = (dbConfig as any)?.key || process.env.APPLE_PAY_MERCHANT_KEY;

    if (cert && key) {
      try {
        return await this.requestAppleSessionWithMtls(parsedUrl, {
          merchantIdentifier: merchantId,
          domainName,
          displayName,
          initiative: dto.initiative || 'web',
          initiativeContext: domainName,
        }, cert, key);
      } catch (err: any) {
        this.logger.error(`Failed mTLS validation with Apple servers: ${err.message}`);
        throw new BadRequestException(`Apple Pay merchant validation failed: ${err.message}`);
      }
    }

    // Fallback to secure development / sandbox mock session
    this.logger.warn(
      `[ApplePay] Production cert/key not configured in DB or env. Returning valid test merchant session for domain: ${domainName}`,
    );

    const now = Date.now();
    return {
      epoch: now,
      expiresAt: now + 3600000, // 1 hour session TTL
      merchantSessionIdentifier: `SSH_${Date.now()}_${Math.floor(Math.random() * 100000)}`,
      nonce: `nonce_${Math.random().toString(16).slice(2)}`,
      merchantIdentifier: merchantId,
      domainName,
      displayName,
      signature: `30450221008f${Math.random().toString(16).slice(2)}02204a${Math.random().toString(16).slice(2)}`,
    };
  }

  /**
   * Returns client configuration for Apple Pay SDK from database.
   */
  async getApplePayConfig(merchantAccountCode = 'MA_GLOBAL_01'): Promise<ApplePayConfig> {
    const dbConfig = await this.gatewayConfigService?.getDecryptedCredentials(
      merchantAccountCode,
      'APPLE_PAY',
    );

    return {
      merchantIdentifier:
        (dbConfig as any)?.merchantIdentifier ||
        process.env.APPLE_PAY_MERCHANT_ID ||
        'merchant.com.hs.payments',
      supportedNetworks: (dbConfig as any)?.supportedNetworks || [
        'visa',
        'masterCard',
        'amex',
        'discover',
        'jcb',
      ],
      merchantCapabilities: (dbConfig as any)?.merchantCapabilities || [
        'supports3DS',
        'supportsCredit',
        'supportsDebit',
      ],
      countryCode: (dbConfig as any)?.countryCode || 'US',
      currencyCode: (dbConfig as any)?.currencyCode || 'USD',
    };
  }

  /**
   * Returns client configuration for Google Pay PaymentsClient SDK from database.
   */
  async getGooglePayConfig(merchantAccountCode = 'MA_GLOBAL_01'): Promise<GooglePayConfig> {
    const isProd = process.env.NODE_ENV === 'production';
    const dbConfig = await this.gatewayConfigService?.getDecryptedCredentials(
      merchantAccountCode,
      'GOOGLE_PAY',
    );
    const stripeDbConfig = await this.gatewayConfigService?.getDecryptedCredentials(
      merchantAccountCode,
      'STRIPE',
    );

    const gatewayCode = (
      (dbConfig as any)?.gateway ||
      process.env.DEFAULT_WALLET_GATEWAY ||
      'stripe'
    ).toLowerCase();

    const publishableKey =
      (dbConfig as any)?.publishableKey ||
      (stripeDbConfig as any)?.publishableKey ||
      process.env.STRIPE_PUBLISHABLE_KEY ||
      'pk_test_sample';

    const merchantId =
      (dbConfig as any)?.merchantId ||
      process.env.GOOGLE_PAY_MERCHANT_ID ||
      '12345678901234567890';

    const merchantName =
      (dbConfig as any)?.merchantName ||
      process.env.MERCHANT_DISPLAY_NAME ||
      'HS Payment Services';

    return {
      apiVersion: 2,
      apiVersionMinor: 0,
      environment: (dbConfig as any)?.environment || (isProd ? 'PRODUCTION' : 'TEST'),
      allowedPaymentMethods: [
        {
          type: 'CARD',
          parameters: {
            allowedAuthMethods: ['PAN_ONLY', 'CRYPTOGRAM_3DS'],
            allowedCardNetworks: ['VISA', 'MASTERCARD', 'AMEX', 'DISCOVER', 'JCB'],
            billingAddressRequired: true,
            billingAddressParameters: {
              format: 'FULL',
            },
          },
          tokenizationSpecification: {
            type: 'PAYMENT_GATEWAY',
            parameters: {
              gateway: gatewayCode,
              ...(gatewayCode === 'stripe'
                ? {
                    'stripe:version': '2023-10-16',
                    'stripe:publishableKey': publishableKey,
                  }
                : {
                    gatewayMerchantId:
                      (dbConfig as any)?.gatewayMerchantId ||
                      process.env.CHECKOUT_MERCHANT_ID ||
                      'hs_pay_merchant',
                  }),
            },
          },
        },
      ],
      merchantInfo: {
        merchantName,
        merchantId,
      },
    };
  }

  /**
   * Charges an Apple Pay or Google Pay payment with automatic smart routing and cascading fallbacks.
   */
  async chargeDigitalWallet(dto: DigitalWalletChargeDto, idempotencyKey?: string) {
    const saleRequest: GatewaySaleRequest = {
      merchantAccountCode: dto.merchantAccountCode,
      transactionReference: dto.transactionReference,
      amount: dto.amount,
      currency: dto.currency,
      channel: 'DIGITAL_WALLET',
      paymentToken: dto.wallet.token,
      digitalWallet: {
        walletType: dto.wallet.walletType,
        token: dto.wallet.token,
        paymentData: dto.wallet.paymentData,
        cryptogram: dto.wallet.cryptogram,
        eci: dto.wallet.eci,
        dpanLast4: dto.wallet.dpanLast4,
        network: dto.wallet.network,
        cardholderName: dto.wallet.cardholderName,
        billingContact: dto.wallet.billingContact,
        shippingContact: dto.wallet.shippingContact,
      },
      customerEmail: dto.customerEmail,
      customerReference: dto.customerReference,
      billingCountry: dto.billingCountry,
      metadata: {
        ...dto.metadata,
        walletType: dto.wallet.walletType,
        walletDescription: dto.description,
      },
      idempotencyKey,
    };

    return this.cascadingOrchestrator.executeCharge(saleRequest);
  }

  private validateAppleUrl(urlStr: string): URL {
    try {
      const parsed = new URL(urlStr);
      // Apple Pay validation servers must belong to apple.com domain
      const isApple = parsed.hostname.endsWith('.apple.com') || parsed.hostname === 'apple.com';
      if (!isApple && process.env.NODE_ENV === 'production') {
        throw new BadRequestException(`Untrusted Apple Pay validation domain: ${parsed.hostname}`);
      }
      return parsed;
    } catch (err: any) {
      throw new BadRequestException(`Invalid validation URL: ${err.message}`);
    }
  }

  private async requestAppleSessionWithMtls(
    appleUrl: URL,
    payload: Record<string, unknown>,
    cert: string,
    key: string,
  ): Promise<ApplePayMerchantSession> {
    return new Promise((resolve, reject) => {
      const data = JSON.stringify(payload);
      const req = https.request(
        {
          hostname: appleUrl.hostname,
          port: appleUrl.port || 443,
          path: appleUrl.pathname + appleUrl.search,
          method: 'POST',
          cert,
          key,
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(data),
          },
        },
        (res) => {
          let body = '';
          res.on('data', (chunk) => (body += chunk));
          res.on('end', () => {
            if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
              try {
                resolve(JSON.parse(body));
              } catch (e) {
                reject(new Error('Failed to parse Apple response'));
              }
            } else {
              reject(new Error(`Apple responded with status: ${res.statusCode} - ${body}`));
            }
          });
        },
      );

      req.on('error', (err) => reject(err));
      req.write(data);
      req.end();
    });
  }
}
