import { BinLookupService } from './bin-lookup.service';

describe('BinLookupService', () => {
  let service: BinLookupService;

  beforeEach(() => {
    service = new BinLookupService();
  });

  it('should identify Visa card from UK', () => {
    const meta = service.lookup('4242420000004242');
    expect(meta.brand).toBe('VISA');
    expect(meta.countryCode).toBe('GB');
    expect(meta.cardType).toBe('DEBIT');
  });

  it('should identify Visa card from Germany', () => {
    const meta = service.lookup('4555550000001234');
    expect(meta.brand).toBe('VISA');
    expect(meta.countryCode).toBe('DE');
  });

  it('should identify Mastercard from US', () => {
    const meta = service.lookup('5100000000001111');
    expect(meta.brand).toBe('MASTERCARD');
    expect(meta.countryCode).toBe('US');
  });

  it('should default safely if card number is empty', () => {
    const meta = service.lookup(undefined);
    expect(meta.brand).toBe('UNKNOWN');
    expect(meta.countryCode).toBe('US');
  });
});
