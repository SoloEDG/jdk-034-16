import { centroid, distance } from '../../../shared/geometry';
import type { Balance, Contacts, Limb, Point, Route, StaminaConstraint } from '../../../shared/types';
import { holdAt } from '../../wall/lib/holds';
import { solveForceSystem } from './force';

export const limbs: Limb[] = ['lh', 'rh', 'lf', 'rf'];
export const limbNames = { lh: '左手', rh: '右手', lf: '左脚', rf: '右脚' };
export const limbTags = { lh: 'LH', rh: 'RH', lf: 'LF', rf: 'RF' };

export function body(route: Route, contacts: Contacts): Point {
  const hands = centroid([holdAt(route, contacts.lh), holdAt(route, contacts.rh)]);
  const feet = centroid([holdAt(route, contacts.lf), holdAt(route, contacts.rf)]);
  return { x: hands.x * .52 + feet.x * .48, y: hands.y * .53 + feet.y * .47 };
}

export interface BalanceOptions {
  energy?: number;
  /** Stamina already reserved for the proposed move. */
  reserved?: number;
}

export function forceUpkeep(balance: Pick<Balance, 'contacts' | 'rho'>): number {
  const active = balance.contacts.filter(item => !item.released);
  const utilization = active.reduce((sum, item) => sum + item.utilization, 0);
  return Math.round((1.2 + utilization * 1.15 + balance.rho * 1.4) * 10) / 10;
}

function withStamina(balance: Balance, energy: number | undefined, reserved = 0): Balance {
  if (energy == null || !Number.isFinite(energy)) return balance;
  const effort = forceUpkeep(balance);
  const required = Math.max(reserved, Math.ceil(effort));
  const stamina: StaminaConstraint = {
    remaining: Math.round(energy * 10) / 10,
    required,
    effort,
    feasible: energy + 1e-7 >= required,
  };
  if (!stamina.feasible && !balance.conflict) {
    return {
      ...balance,
      feasible: false,
      stamina,
      conflict: {
        direction: 'stamina',
        supportDirection: 'stamina',
        motionDirection: 'stamina',
        label: '剩余体力不足',
        detail: `维持该受力分配至少需要 ${required} 点体力，当前仅剩 ${Math.round(energy)} 点。`,
      },
    };
  }
  return { ...balance, stamina };
}

export function balance(
  route: Route,
  contacts: Contacts,
  released?: Limb,
  options?: number | BalanceOptions,
): Balance {
  const normalizedOptions: BalanceOptions = typeof options === 'number' ? { energy: options } : (options ?? {});
  const center = body(route, contacts);
  const anchors = limbs.map(limb => ({
    limb,
    holdId: contacts[limb],
    ...holdAt(route, contacts[limb]),
    released: limb === released,
  }));
  const activeAnchors = anchors.filter(anchor => !anchor.released);
  const span = Math.max(...activeAnchors.map(anchor => distance(center, anchor)));
  const anchorCenter = centroid(activeAnchors);
  const lateralStrain = Math.abs(center.x - anchorCenter.x) / 120;
  const spanStrain = Math.max(0, span - 112) / 95;
  const loadMagnitude = 4.05 + route.tilt / 30 + lateralStrain * .25 + spanStrain;
  const load: Point = { x: 0, y: Math.round(loadMagnitude * 1000) / 1000 };

  const solved = solveForceSystem(route, { center, anchors, load, span });
  return withStamina(solved, normalizedOptions.energy, normalizedOptions.reserved);
}
