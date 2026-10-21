import {
  assertValidTransition,
  isValidTransition,
  InvalidStateTransitionError,
  ALLOWED_STATE_TRANSITIONS,
} from './transaction-state-machine';
import { PaymentStatus } from '../../gateways/interfaces/payment-gateway-adapter.interface';

describe('TransactionStateMachine', () => {
  describe('isValidTransition', () => {
    it('should allow valid transitions from INITIATED', () => {
      expect(isValidTransition('INITIATED', 'PENDING')).toBe(true);
      expect(isValidTransition('INITIATED', 'CAPTURED')).toBe(true);
      expect(isValidTransition('INITIATED', 'DECLINED')).toBe(true);
      expect(isValidTransition('INITIATED', 'FAILED')).toBe(true);
    });

    it('should allow valid transitions from CAPTURED to REFUNDED and PARTIALLY_REFUNDED', () => {
      expect(isValidTransition('CAPTURED', 'REFUNDED')).toBe(true);
      expect(isValidTransition('CAPTURED', 'PARTIALLY_REFUNDED')).toBe(true);
    });

    it('should disallow illegal transitions from terminal states', () => {
      expect(isValidTransition('DECLINED', 'CAPTURED')).toBe(false);
      expect(isValidTransition('FAILED', 'CAPTURED')).toBe(false);
      expect(isValidTransition('REFUNDED', 'CAPTURED')).toBe(false);
      expect(isValidTransition('VOIDED', 'CAPTURED')).toBe(false);
    });
  });

  describe('assertValidTransition', () => {
    it('should not throw on valid transition', () => {
      expect(() => assertValidTransition('INITIATED', 'CAPTURED')).not.toThrow();
      expect(() => assertValidTransition('AUTHORIZED', 'CAPTURED')).not.toThrow();
    });

    it('should throw InvalidStateTransitionError on illegal transition', () => {
      expect(() => assertValidTransition('DECLINED', 'CAPTURED')).toThrow(
        InvalidStateTransitionError,
      );
      try {
        assertValidTransition('REFUNDED', 'CAPTURED');
      } catch (err) {
        expect(err).toBeInstanceOf(InvalidStateTransitionError);
        expect((err as InvalidStateTransitionError).from).toBe('REFUNDED');
        expect((err as InvalidStateTransitionError).to).toBe('CAPTURED');
      }
    });
  });

  describe('ALLOWED_STATE_TRANSITIONS completeness', () => {
    it('should define transitions for all PaymentStatus states', () => {
      const allStatuses: PaymentStatus[] = [
        'INITIATED',
        'PENDING',
        'AUTHORIZED',
        'CAPTURED',
        'DECLINED',
        'FAILED',
        'VOIDED',
        'PARTIALLY_REFUNDED',
        'REFUNDED',
      ];
      for (const status of allStatuses) {
        expect(ALLOWED_STATE_TRANSITIONS[status]).toBeDefined();
        expect(Array.isArray(ALLOWED_STATE_TRANSITIONS[status])).toBe(true);
      }
    });
  });
});
