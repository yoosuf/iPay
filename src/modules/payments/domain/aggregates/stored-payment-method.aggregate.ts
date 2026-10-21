import { v4 as uuidv4 } from 'uuid';
import { CardSummary } from '../value-objects/card-summary.value-object';
import { PaymentMethodTokenizedDomainEvent } from '../events/payment-domain-events';

export class StoredPaymentMethodAggregate {
  private _isDefault: boolean;
  private _isRevoked: boolean;
  private readonly _domainEvents: unknown[] = [];

  constructor(
    public readonly id: string,
    public readonly tenantId: string,
    public readonly customerReference: string,
    public readonly gatewayToken: string,
    public readonly cardSummary: CardSummary,
    isDefault = false,
    isRevoked = false,
    public readonly createdAt: Date = new Date(),
  ) {
    if (!gatewayToken || gatewayToken.trim().length === 0) {
      throw new Error('Stored payment method gatewayToken cannot be empty');
    }
    if (!customerReference || customerReference.trim().length === 0) {
      throw new Error('Customer reference cannot be empty');
    }

    this._isDefault = isDefault;
    this._isRevoked = isRevoked;
  }

  get isDefault(): boolean {
    return this._isDefault;
  }

  get isRevoked(): boolean {
    return this._isRevoked;
  }

  get domainEvents(): ReadonlyArray<unknown> {
    return Object.freeze([...this._domainEvents]);
  }

  clearDomainEvents(): void {
    this._domainEvents.length = 0;
  }

  setDefault(): void {
    if (this._isRevoked) {
      throw new Error('Cannot set a revoked payment method as default');
    }
    this._isDefault = true;
  }

  unsetDefault(): void {
    this._isDefault = false;
  }

  revoke(): void {
    this._isRevoked = true;
    this._isDefault = false;
  }

  static create(params: {
    tenantId: string;
    customerReference: string;
    gatewayToken: string;
    cardSummary: CardSummary;
    isDefault?: boolean;
  }): StoredPaymentMethodAggregate {
    const id = uuidv4();
    const aggregate = new StoredPaymentMethodAggregate(
      id,
      params.tenantId,
      params.customerReference,
      params.gatewayToken,
      params.cardSummary,
      params.isDefault ?? false,
      false,
    );

    aggregate._domainEvents.push(
      new PaymentMethodTokenizedDomainEvent(
        aggregate.id,
        aggregate.tenantId,
        'MA_GLOBAL_01',
        aggregate.customerReference,
        'STRIPE',
        aggregate.cardSummary.brand,
        aggregate.cardSummary.maskedPan,
      ),
    );

    return aggregate;
  }
}
