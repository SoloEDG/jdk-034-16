import type { Balance, HoldKind } from '../../../shared/types';
import { grip } from '../../wall/lib/holds';

/**
 * Deterministic exertion score from the very same force allocation used by
 * the equilibrium check. It intentionally uses magnitudes and cap utilisation,
 * not the sum of each hold's independent maximum.
 */
export function forceExertion(balance: Balance): number {
  return balance.contacts
    .filter(contact => !contact.released)
    .reduce((sum, contact) => {
      const modeWeight = contact.mode === 'pull' ? 0.58 : contact.mode === 'push' ? 0.46 : 0.35;
      return sum + contact.magnitude * modeWeight + contact.utilization * 1.15;
    }, 0);
}

export function allocationCost(...balances: Array<Balance | undefined>): number {
  const total = balances.reduce((sum, balance) => sum + (balance ? forceExertion(balance) : 0), 0);
  return Math.max(0, Math.ceil(total / 4.2 - 0.001));
}

export function moveCost(
  travel: number,
  kind: HoldKind,
  tilt: number,
  support: number | Balance,
  landing?: Balance,
) {
  const reachCost = Math.max(1, Math.ceil(travel / 44));
  const margin = typeof support === 'number' ? support : support.margin;
  const scalarLeverageCost = Math.max(0, Math.ceil(2 - margin));
  const forceCost = typeof support === 'number'
    ? scalarLeverageCost
    : Math.max(scalarLeverageCost, allocationCost(support, landing));
  return 1 + reachCost + grip[kind].cost + Math.floor(tilt / 9) + forceCost;
}

export function staminaBand(remaining: number, max: number) {
  const ratio = remaining / max;
  return ratio <= .2 ? 'low' : ratio <= .45 ? 'medium' : 'high';
}
