import { GatewaySaleRequest } from '../../gateways/interfaces/payment-gateway-adapter.interface';
import { RoutingPlan } from '../smart-routing.service';

/**
 * Open/Closed Principle (OCP): Interface for all routing rule decision strategies.
 * New payment channels or custom acquirer rules can be registered without modifying existing strategies.
 */
export interface IRoutingRuleStrategy {
  /**
   * Priority of execution. Lower integer = evaluated earlier.
   */
  readonly priority: number;

  /**
   * Evaluates if this strategy applies to the incoming payment request.
   */
  canHandle(request: GatewaySaleRequest): boolean;

  /**
   * Resolves the primary acquirer and fallback cascade chain.
   */
  resolve(request: GatewaySaleRequest): RoutingPlan;
}
