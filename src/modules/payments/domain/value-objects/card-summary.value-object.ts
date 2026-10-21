import {
  CardBrand,
  DigitalWalletType,
} from '../../../gateways/interfaces/payment-gateway-adapter.interface';

/**
 * CardSummary Value Object.
 * Enforces PCI-DSS SAQ-A boundaries: stores only safe masked card representation.
 */
export class CardSummaryVO {
  readonly brand: CardBrand | string;
  readonly last4: string;
  readonly expMonth?: string;
  readonly expYear?: string;
  readonly isDigitalWallet: boolean;
  readonly walletType?: DigitalWalletType;

  constructor(params: {
    brand: CardBrand | string;
    last4: string;
    expMonth?: string;
    expYear?: string;
    isDigitalWallet?: boolean;
    walletType?: DigitalWalletType;
  }) {
    if (!params.last4 || params.last4.length !== 4) {
      throw new Error(`Invalid card last4: '${params.last4}'. Must be exactly 4 digits`);
    }

    this.brand = params.brand ? String(params.brand).toUpperCase() : 'UNKNOWN';
    this.last4 = params.last4;
    this.expMonth = params.expMonth;
    this.expYear = params.expYear;
    this.isDigitalWallet = Boolean(params.isDigitalWallet);
    this.walletType = params.walletType;
  }

  get maskedPan(): string {
    return `**** **** **** ${this.last4}`;
  }

  toJSON() {
    return {
      brand: this.brand,
      last4: this.last4,
      expMonth: this.expMonth,
      expYear: this.expYear,
      isDigitalWallet: this.isDigitalWallet,
      walletType: this.walletType,
      maskedPan: this.maskedPan,
    };
  }

  static fromTokenizedCard(params: {
    last4: string;
    brand?: string;
    expiryMonth?: number | string;
    expiryYear?: number | string;
  }): CardSummaryVO {
    return new CardSummaryVO({
      last4: params.last4,
      brand: params.brand || 'UNKNOWN',
      expMonth: params.expiryMonth ? String(params.expiryMonth) : undefined,
      expYear: params.expiryYear ? String(params.expiryYear) : undefined,
    });
  }
}

export { CardSummaryVO as CardSummary };

