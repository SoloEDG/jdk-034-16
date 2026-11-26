import type { Contacts, Move, Preview, Route } from '../../../shared/types';
import { holdAt } from '../../wall/lib/holds';
import { balance } from '../../limbs/lib/support';
import { isHand, measureReach } from '../../limbs/lib/reach';
import { moveCost } from '../../stamina/lib/cost';

export function evaluate(route: Route, contacts: Contacts, move: Move, energy: number): Preview | null {
  const target = holdAt(route, move.target);
  if (Object.values(contacts).includes(target.id) || isHand(move.limb) === (target.kind === 'step')) return null;

  const next = { ...contacts, [move.limb]: target.id };
  const measure = measureReach(route, contacts, move.limb, target.id, energy);
  const support = balance(route, contacts, move.limb);
  const landing = balance(route, next);
  const cost = moveCost(measure.travel, target.kind, route.tilt, support, landing);
  const hasEnoughEnergy = energy + 1e-7 >= cost;
  const physicsFailure = !support.feasible || !landing.feasible;
  const staminaConflict = {
    direction: 'stamina' as const,
    supportDirection: 'stamina' as const,
    motionDirection: 'stamina' as const,
    label: '剩余体力不足',
    detail: `这个受力分配需要 ${cost} 点体力，当前只剩 ${Math.round(energy)} 点；各支点上限不能同时按最大值使用。`,
  };

  for (const balance of [support, landing]) {
    balance.stamina = {
      remaining: Math.round(energy * 10) / 10,
      required: cost,
      effort: cost,
      feasible: hasEnoughEnergy,
    };
    if (!hasEnoughEnergy) {
      balance.feasible = false;
      balance.conflict ??= staminaConflict;
    }
  }

  const failure = measure.distance > measure.reach ? 'reach'
    : physicsFailure ? 'support'
    : !hasEnoughEnergy ? 'energy' : null;

  const conflict = !support.feasible && support.conflict?.direction !== 'stamina' ? support.conflict
    : !landing.feasible && landing.conflict?.direction !== 'stamina' ? landing.conflict
    : !hasEnoughEnergy ? staminaConflict
    : support.conflict ?? landing.conflict;

  return { move, next, cost, distance: measure.distance, reach: measure.reach, support, landing, failure, conflict, conflictDirection: conflict?.direction ?? null };
}

export const failures = {
  reach: '超出可触及范围',
  support: '方向受力或力矩无法平衡',
  energy: '剩余体力不足',
};
