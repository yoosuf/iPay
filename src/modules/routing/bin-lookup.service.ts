import { Injectable } from '@nestjs/common';
import { CardBrand } from '../gateways/interfaces/payment-gateway-adapter.interface';

export interface BinMetadata {
  brand: CardBrand;
  countryCode: string; // ISO 3166-1 alpha-2 (e.g. 'US', 'GB', 'DE', 'BR')
  cardType: 'DEBIT' | 'CREDIT' | 'PREPAID';
  isDomestic: (merchantCountry: string) => boolean;
}

@Injectable()
export class BinLookupService {
  /**
   * Enriches card BIN data based on the first 6-8 digits of a card number or explicit BIN
   */
  lookup(cardNumberOrBin?: string): BinMetadata {
    if (!cardNumberOrBin) {
      return {
        brand: 'UNKNOWN',
        countryCode: 'US', // default fallback
        cardType: 'CREDIT',
        isDomestic: () => false,
      };
    }

    const clean = cardNumberOrBin.replace(/\D/g, '');
    const firstDigit = clean[0];
    const firstTwo = clean.slice(0, 2);
    const firstSix = clean.slice(0, 6);

    let brand: BinMetadata['brand'] = 'UNKNOWN';
    if (firstDigit === '4') brand = 'VISA';
    else if (['51', '52', '53', '54', '55'].includes(firstTwo)) brand = 'MASTERCARD';
    else if (['34', '37'].includes(firstTwo)) brand = 'AMEX';
    else if (firstTwo === '60' || firstTwo === '65') brand = 'DISCOVER';

    // Heuristic mock lookup for known test BIN ranges
    let countryCode = 'US';
    let cardType: BinMetadata['cardType'] = 'CREDIT';

    if (firstSix.startsWith('400000') || firstSix.startsWith('411111')) {
      countryCode = 'US';
      cardType = 'CREDIT';
    } else if (firstSix.startsWith('424242')) {
      countryCode = 'GB'; // United Kingdom
      cardType = 'DEBIT';
    } else if (firstSix.startsWith('455555')) {
      countryCode = 'DE'; // Germany / EU
      cardType = 'DEBIT';
    } else if (firstSix.startsWith('506774') || firstSix.startsWith('506775')) {
      countryCode = 'BR'; // Brazil
      cardType = 'DEBIT';
    }

    return {
      brand,
      countryCode,
      cardType,
      isDomestic: (merchantCountry: string) => countryCode.toUpperCase() === merchantCountry.toUpperCase(),
    };
  }
}
