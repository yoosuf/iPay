import { MerchantAccountAggregate } from './merchant-account.aggregate';

describe('MerchantAccountAggregate (DDD Tenancy Invariants)', () => {
  it('should initialize active merchant account with validated business type', () => {
    const account = new MerchantAccountAggregate(
      'ma-1',
      'tenant-1',
      'MA_GLOBAL_01',
      'SAAS',
      'Global SaaS Account',
      'USD',
      true,
    );

    expect(account.code).toBe('MA_GLOBAL_01');
    expect(account.businessType).toBe('SAAS');
    expect(account.name).toBe('Global SaaS Account');
    expect(account.defaultCurrency).toBe('USD');
    expect(account.isActive).toBe(true);
  });

  it('should throw if invalid business type is passed', () => {
    expect(
      () =>
        new MerchantAccountAggregate(
          'ma-2',
          'tenant-1',
          'MA_INVALID',
          'INVALID_TYPE' as any,
        ),
    ).toThrow('Invalid businessType');
  });

  it('should throw if empty code is provided', () => {
    expect(
      () =>
        new MerchantAccountAggregate(
          'ma-3',
          'tenant-1',
          '   ',
          'ECOM',
        ),
    ).toThrow('code cannot be empty');
  });

  it('should allow deactivation, reactivation, and details updates', () => {
    const account = new MerchantAccountAggregate(
      'ma-4',
      'tenant-1',
      'MA_RETAIL_SYDNEY',
      'RETAIL_POS',
      'Sydney Retail POS',
      'AUD',
    );

    account.deactivate();
    expect(account.isActive).toBe(false);

    account.activate();
    expect(account.isActive).toBe(true);

    account.updateDetails('Sydney Flagship Store', 'aud');
    expect(account.name).toBe('Sydney Flagship Store');
    expect(account.defaultCurrency).toBe('AUD');
  });
});
