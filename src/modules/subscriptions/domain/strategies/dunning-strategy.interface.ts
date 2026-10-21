export interface DunningDecision {
  shouldRetry: boolean;
  nextRetryDate?: Date;
  attemptNumber: number;
}

export interface IDunningStrategy {
  readonly name: string;
  readonly maxAttempts: number;
  calculateNextRetry(currentAttempts: number, fromDate?: Date): DunningDecision;
}
