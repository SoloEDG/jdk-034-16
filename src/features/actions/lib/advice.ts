import type { Contacts, MoveAdvice, Route } from '../../../shared/types';
import { limbs, limbNames } from '../../limbs/lib/support';
import { evaluate } from './evaluate';

/**
 * Reproducible ranking of every legal next move. Sorting is fully total so the
 * same pose and stamina always produce the same comparison order.
 */
export function adviseMoves(
  route: Route,
  contacts: Contacts,
  energy: number,
  options: { limit?: number; includeUnsafe?: boolean } = {},
): MoveAdvice[] {
  const advice: MoveAdvice[] = [];

  for (const limb of limbs) {
    for (const hold of route.holds) {
      const preview = evaluate(route, contacts, { limb, target: hold.id }, energy);
      if (!preview) continue;
      if (preview.failure && !options.includeUnsafe) continue;

      const supportMargin = Math.min(preview.support.margin, preview.landing.margin);
      advice.push({
        move: preview.move,
        cost: preview.cost,
        margin: supportMargin,
        landingMargin: preview.landing.margin,
        supportMargin: preview.support.margin,
        feasible: !preview.failure,
        failure: preview.failure,
        label: `${limbNames[limb]} → ${hold.id}`,
      });
    }
  }

  advice.sort((a, b) => {
    if (a.feasible !== b.feasible) return a.feasible ? -1 : 1;
    if (b.margin !== a.margin) return b.margin - a.margin;
    if (b.landingMargin !== a.landingMargin) return b.landingMargin - a.landingMargin;
    if (a.cost !== b.cost) return a.cost - b.cost;
    if (a.move.limb !== b.move.limb) return limbs.indexOf(a.move.limb) - limbs.indexOf(b.move.limb);
    return a.move.target.localeCompare(b.move.target, undefined, { numeric: true });
  });

  return options.limit ? advice.slice(0, options.limit) : advice;
}
