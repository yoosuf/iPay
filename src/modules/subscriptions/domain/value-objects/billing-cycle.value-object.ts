export type BillingInterval = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

export class BillingCycle {
  readonly interval: BillingInterval;

  constructor(interval: BillingInterval = 'MONTHLY') {
    const validIntervals: BillingInterval[] = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];
    if (!validIntervals.includes(interval)) {
      throw new Error(`Invalid billing interval: ${interval}`);
    }
    this.interval = interval;
    Object.freeze(this);
  }

  computeNextBillingDate(fromDate: Date = new Date()): Date {
    const next = new Date(fromDate.getTime());
    switch (this.interval) {
      case 'DAILY':
        next.setDate(next.getDate() + 1);
        break;
      case 'WEEKLY':
        next.setDate(next.getDate() + 7);
        break;
      case 'MONTHLY':
        next.setMonth(next.getMonth() + 1);
        break;
      case 'YEARLY':
        next.setFullYear(next.getFullYear() + 1);
        break;
    }
    return next;
  }
}
