import { CurrencyCode } from '../../../gateways/interfaces/payment-gateway-adapter.interface';

const ZERO_DECIMAL_CURRENCIES = new Set(['JPY', 'KRW', 'VND', 'CLP']);

/**
 * Money Value Object (Domain-Driven Design).
 * Guarantees mathematical precision, non-negativity, and currency safety invariants.
 */
export class Money {
  private readonly _amount: number;
  private readonly _currency: CurrencyCode;

  constructor(amount: number, currency: CurrencyCode) {
    if (amount === undefined || amount === null || isNaN(amount)) {
      throw new Error('Money amount must be a valid number');
    }
    if (amount < 0) {
      throw new Error(`Money amount cannot be negative: ${amount}`);
    }
    if (!currency || typeof currency !== 'string' || currency.trim().length === 0) {
      throw new Error('Money currency must be a valid non-empty string');
    }

    const upperCurrency = currency.toUpperCase().trim();
    if (upperCurrency.length < 3) {
      throw new Error('Currency code must be a 3-letter uppercase ISO-4217 code');
    }

    if (ZERO_DECIMAL_CURRENCIES.has(upperCurrency)) {
      this._amount = Math.round(amount);
    } else {
      const isCrypto = upperCurrency === 'USDT' || upperCurrency === 'USDC';
      const factor = isCrypto ? 10000 : 100;
      this._amount = Math.round(amount * factor) / factor;
    }

    this._currency = upperCurrency;
  }

  static fromMinorUnits(minorUnits: number, currency: CurrencyCode): Money {
    const upper = currency.toUpperCase().trim();
    if (ZERO_DECIMAL_CURRENCIES.has(upper)) {
      return new Money(minorUnits, currency);
    }
    return new Money(minorUnits / 100, currency);
  }

  toMinorUnits(): number {
    if (ZERO_DECIMAL_CURRENCIES.has(this._currency)) {
      return Math.round(this._amount);
    }
    return Math.round(this._amount * 100);
  }

  get amount(): number {
    return this._amount;
  }

  get currency(): CurrencyCode {
    return this._currency;
  }

  add(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this._amount + other.amount, this._currency);
  }

  subtract(other: Money): Money {
    this.assertSameCurrency(other);
    if (this._amount < other.amount) {
      throw new Error(`Cannot subtract ${other.amount} ${other.currency} from ${this._amount} ${this._currency}`);
    }
    return new Money(this._amount - other.amount, this._currency);
  }

  equals(other: Money): boolean {
    return this._amount === other.amount && this._currency === other.currency;
  }

  isZero(): boolean {
    return this._amount === 0;
  }

  toString(): string {
    return `${this._amount.toFixed(2)} ${this._currency}`;
  }

  private assertSameCurrency(other: Money): void {
    if (this._currency !== other.currency) {
      throw new Error(`Cannot add Money of different currencies: ${this._currency} and ${other.currency}`);
    }
  }
}
