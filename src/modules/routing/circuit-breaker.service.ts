import { Injectable, Logger } from '@nestjs/common';
import { GatewayCode } from '../gateways/interfaces/payment-gateway-adapter.interface';

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

interface GatewayMetric {
  success: boolean;
  timestamp: number;
}

@Injectable()
export class CircuitBreakerService {
  private readonly logger = new Logger(CircuitBreakerService.name);
  private readonly metrics = new Map<string, GatewayMetric[]>();
  private readonly circuitStates = new Map<string, { state: CircuitState; openedAt?: number }>();

  private readonly FAILURE_THRESHOLD = 0.25; // 25% failure trips the circuit
  private readonly MIN_SAMPLE_SIZE = 5;
  private readonly COOLDOWN_MS = 60000; // 60 seconds

  isHealthy(gatewayCode: GatewayCode): boolean {
    const code = gatewayCode.toUpperCase();
    const entry = this.circuitStates.get(code);

    if (!entry || entry.state === 'CLOSED') {
      return true;
    }

    if (entry.state === 'OPEN') {
      const elapsed = Date.now() - (entry.openedAt || 0);
      if (elapsed > this.COOLDOWN_MS) {
        // Transition to HALF_OPEN (probe)
        this.circuitStates.set(code, { state: 'HALF_OPEN' });
        this.logger.log(`Circuit for ${code} transitioned to HALF_OPEN`);
        return true;
      }
      return false;
    }

    return true; // HALF_OPEN allows canary traffic
  }

  recordResult(gatewayCode: GatewayCode, isSuccess: boolean): void {
    const code = gatewayCode.toUpperCase();
    let history = this.metrics.get(code);
    if (!history) {
      history = [];
      this.metrics.set(code, history);
    }

    history.push({ success: isSuccess, timestamp: Date.now() });
    if (history.length > 50) history.shift(); // sliding window of 50

    if (!isSuccess) {
      this.evaluateTrip(code);
    } else {
      const entry = this.circuitStates.get(code);
      if (entry?.state === 'HALF_OPEN') {
        this.circuitStates.set(code, { state: 'CLOSED' });
        this.logger.log(`Circuit for ${code} recovered to CLOSED`);
      }
    }
  }

  trip(gatewayCode: string): void {
    const code = gatewayCode.toUpperCase();
    this.circuitStates.set(code, { state: 'OPEN', openedAt: Date.now() });
    this.logger.warn(`🚨 Circuit Breaker TRIPPED to OPEN for gateway ${code}!`);
  }

  reset(gatewayCode: string): void {
    this.circuitStates.set(gatewayCode.toUpperCase(), { state: 'CLOSED' });
  }

  private evaluateTrip(code: string): void {
    const history = this.metrics.get(code) || [];
    if (history.length < this.MIN_SAMPLE_SIZE) return;

    const failures = history.filter(h => !h.success).length;
    const rate = failures / history.length;

    if (rate >= this.FAILURE_THRESHOLD) {
      this.trip(code);
    }
  }
}
