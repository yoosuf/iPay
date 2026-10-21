import { PaymentStatus } from '../../gateways/interfaces/payment-gateway-adapter.interface';

/**
 * Type-Safe Finite State Machine (FSM) defining valid payment lifecycle transitions.
 * Illegal state transitions are prevented at compile time and runtime.
 */
export const ALLOWED_STATE_TRANSITIONS: Readonly<Record<PaymentStatus, readonly PaymentStatus[]>> = {
  INITIATED: ['PENDING', 'AUTHORIZED', 'CAPTURED', 'DECLINED', 'FAILED'],
  PENDING: ['AUTHORIZED', 'CAPTURED', 'DECLINED', 'FAILED'],
  AUTHORIZED: ['CAPTURED', 'VOIDED'],
  CAPTURED: ['PARTIALLY_REFUNDED', 'REFUNDED'],
  PARTIALLY_REFUNDED: ['PARTIALLY_REFUNDED', 'REFUNDED'],
  REFUNDED: [],
  VOIDED: [],
  DECLINED: [],
  FAILED: [],
} as const;

export class InvalidStateTransitionError extends Error {
  constructor(public readonly from: PaymentStatus, public readonly to: PaymentStatus) {
    super(`Illegal transaction state transition: cannot transition from '${from}' to '${to}'.`);
    this.name = 'InvalidStateTransitionError';
  }
}

export function assertValidTransition(from: PaymentStatus, to: PaymentStatus): void {
  const allowed = ALLOWED_STATE_TRANSITIONS[from];
  if (!allowed.includes(to)) {
    throw new InvalidStateTransitionError(from, to);
  }
}

export function isValidTransition(from: PaymentStatus, to: PaymentStatus): boolean {
  return ALLOWED_STATE_TRANSITIONS[from].includes(to);
}
