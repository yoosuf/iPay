import { IDunningStrategy, DunningDecision } from './dunning-strategy.interface';

/**
 * Exponential Backoff Dunning Strategy:
 * Attempt 1: +24 hours (1 day)
 * Attempt 2: +48 hours (2 days)
 * Attempt 3: +72 hours (3 days)
 * Attempt 4: +120 hours (5 days)
 * Max Attempts: 4 (Total 11-day grace period before marking UNPAID)
 */
export class ExponentialBackoffDunningStrategy implements IDunningStrategy {
  readonly name = 'EXPONENTIAL_BACKOFF';
  readonly maxAttempts = 4;

  // Delays in hours for each subsequent retry attempt
  private readonly delaysHours = [24, 48, 72, 120];

  calculateNextRetry(currentAttempts: number, fromDate: Date = new Date()): DunningDecision {
    const attemptNumber = currentAttempts + 1;
    if (attemptNumber > this.maxAttempts) {
      return {
        shouldRetry: false,
        attemptNumber,
      };
    }

    const delayHours = this.delaysHours[currentAttempts] ?? 120;
    const nextRetryDate = new Date(fromDate.getTime() + delayHours * 60 * 60 * 1000);

    return {
      shouldRetry: true,
      nextRetryDate,
      attemptNumber,
    };
  }
}
