import { EntryDirection } from '../../entities/ledger-entry.entity';
import { Money } from '../../../payments/domain/value-objects/money.value-object';

export class PostingLine {
  readonly accountCode: string;
  readonly direction: EntryDirection;
  readonly money: Money;
  readonly narration?: string;

  constructor(
    accountCode: string,
    direction: EntryDirection,
    money: Money,
    narration?: string,
  ) {
    if (!accountCode || accountCode.trim().length === 0) {
      throw new Error('Ledger PostingLine must have a non-empty accountCode');
    }
    if (money.amount <= 0) {
      throw new Error(`Ledger PostingLine amount must be strictly positive (> 0), got: ${money.amount}`);
    }

    this.accountCode = accountCode.trim();
    this.direction = direction;
    this.money = money;
    this.narration = narration;
    Object.freeze(this);
  }

  isDebit(): boolean {
    return this.direction === EntryDirection.DEBIT;
  }

  isCredit(): boolean {
    return this.direction === EntryDirection.CREDIT;
  }
}
