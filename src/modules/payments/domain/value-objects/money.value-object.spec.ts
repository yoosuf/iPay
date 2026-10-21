import { Money } from './money.value-object';

describe('Money Value Object', () => {
  it('should construct a valid Money value object with rounded precision', () => {
    const money = new Money(19.994, 'usd');
    expect(money.amount).toBe(19.99);
    expect(money.currency).toBe('USD');
  });

  it('should throw an error for negative amount', () => {
    expect(() => new Money(-5.0, 'USD')).toThrow('Money amount cannot be negative');
  });

  it('should throw an error for invalid currency code', () => {
    expect(() => new Money(10.0, 'US')).toThrow('Currency code must be a 3-letter uppercase ISO-4217 code');
  });

  it('should add money of same currency', () => {
    const m1 = new Money(10.5, 'USD');
    const m2 = new Money(5.25, 'USD');
    const sum = m1.add(m2);

    expect(sum.amount).toBe(15.75);
    expect(sum.currency).toBe('USD');
  });

  it('should reject adding money of different currencies', () => {
    const m1 = new Money(10.0, 'USD');
    const m2 = new Money(10.0, 'EUR');
    expect(() => m1.add(m2)).toThrow('Cannot add Money of different currencies: USD and EUR');
  });

  it('should subtract money correctly and prevent overdraft', () => {
    const m1 = new Money(20.0, 'USD');
    const m2 = new Money(5.0, 'USD');
    expect(m1.subtract(m2).amount).toBe(15.0);

    const m3 = new Money(25.0, 'USD');
    expect(() => m1.subtract(m3)).toThrow('Cannot subtract 25 USD from 20 USD');
  });

  it('should convert to minor units (cents) and back from minor units', () => {
    const money = Money.fromMinorUnits(1999, 'USD');
    expect(money.amount).toBe(19.99);
    expect(money.toMinorUnits()).toBe(1999);
  });

  it('should correctly handle zero-decimal currencies like JPY', () => {
    const jpy = Money.fromMinorUnits(2500, 'JPY');
    expect(jpy.amount).toBe(2500);
    expect(jpy.toMinorUnits()).toBe(2500);
  });

  it('should check equality correctly', () => {
    const m1 = new Money(50.0, 'USD');
    const m2 = new Money(50.0, 'USD');
    const m3 = new Money(50.0, 'EUR');
    expect(m1.equals(m2)).toBe(true);
    expect(m1.equals(m3)).toBe(false);
  });
});
