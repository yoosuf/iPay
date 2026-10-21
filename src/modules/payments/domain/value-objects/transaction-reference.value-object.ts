/**
 * TransactionReference Value Object.
 * Enforces business invariants for transaction references across all channels.
 */
export class TransactionReference {
  private readonly _value: string;

  constructor(reference: string) {
    if (!reference || typeof reference !== 'string') {
      throw new Error('TransactionReference must be a non-empty string');
    }

    const trimmed = reference.trim();
    if (trimmed.length < 3 || trimmed.length > 64) {
      throw new Error(`TransactionReference length must be between 3 and 64 characters (got: ${trimmed.length})`);
    }

    // Must be safe for URLs, idempotency keys, and database unique constraints
    const validPattern = /^[a-zA-Z0-9_\-\.:]+$/;
    if (!validPattern.test(trimmed)) {
      throw new Error(`TransactionReference '${trimmed}' contains invalid characters. Allowed: alphanumeric, -, _, ., :`);
    }

    this._value = trimmed;
  }

  get value(): string {
    return this._value;
  }

  equals(other: TransactionReference): boolean {
    return this._value === other.value;
  }

  toString(): string {
    return this._value;
  }
}
