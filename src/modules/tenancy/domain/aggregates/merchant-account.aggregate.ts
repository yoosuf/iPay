export type BusinessType = 'ECOM' | 'SAAS' | 'CREATOR' | 'RETAIL_POS' | 'MARKETPLACE' | 'GLOBAL';

export class MerchantAccountAggregate {
  private _isActive: boolean;
  private _name: string;
  private _defaultCurrency: string;

  constructor(
    public readonly id: string,
    public readonly tenantId: string,
    public readonly code: string,
    public readonly businessType: BusinessType,
    name = 'Primary Merchant Account',
    defaultCurrency = 'USD',
    isActive = true,
    public readonly createdAt: Date = new Date(),
  ) {
    if (!code || code.trim().length === 0) {
      throw new Error('MerchantAccount code cannot be empty');
    }

    const validTypes: BusinessType[] = ['ECOM', 'SAAS', 'CREATOR', 'RETAIL_POS', 'MARKETPLACE', 'GLOBAL'];
    if (!validTypes.includes(businessType)) {
      throw new Error(`Invalid businessType: ${businessType}`);
    }

    this._name = name;
    this._defaultCurrency = defaultCurrency.toUpperCase().trim();
    this._isActive = isActive;
  }

  get name(): string {
    return this._name;
  }

  get defaultCurrency(): string {
    return this._defaultCurrency;
  }

  get isActive(): boolean {
    return this._isActive;
  }

  deactivate(): void {
    this._isActive = false;
  }

  activate(): void {
    this._isActive = true;
  }

  updateDetails(name: string, defaultCurrency: string): void {
    if (name) this._name = name;
    if (defaultCurrency) this._defaultCurrency = defaultCurrency.toUpperCase().trim();
  }
}
