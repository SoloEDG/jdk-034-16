import type { ForceBand, ForceMode, Hold } from '../../../shared/types';
import { grip } from '../../wall/lib/holds';

interface Preset {
  halfAngle: number;
  capFactor: number;
}

const PRESETS: Record<Hold['kind'], Record<ForceMode, Preset>> = {
  jug: {
    pull: { halfAngle: 58, capFactor: 1 },
    push: { halfAngle: 42, capFactor: 0.42 },
  },
  edge: {
    pull: { halfAngle: 36, capFactor: 1 },
    push: { halfAngle: 30, capFactor: 0.46 },
  },
  slope: {
    pull: { halfAngle: 25, capFactor: 1 },
    push: { halfAngle: 24, capFactor: 0.42 },
  },
  step: {
    push: { halfAngle: 48, capFactor: 1 },
    pull: { halfAngle: 28, capFactor: 0.34 },
  },
};

type Loose = Record<string, unknown>;

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function bandFromRange(mode: ForceMode, input: unknown,
  fallbackCenter: number, fallbackHalf: number, fallbackMax: number): ForceBand | null {
  if (input == null) return null;
  const range: Loose = typeof input === 'number' ? { max: input } : input as Loose;

  const otherCap = ['maxForce', 'force', 'limit', 'cap', 'strength']
    .map(key => finiteNumber(range[key]))
    .find((value): value is number => value != null && value > 0);
  const hasExplicitAngleFields = range.minAngle != null || range.maxAngle != null
    || Array.isArray(range.angles) || Array.isArray(range.angleRange)
    || Array.isArray(range.range) || Array.isArray(range.arc);
  const ambiguousMinMaxAngles = finiteNumber(range.min) != null && finiteNumber(range.max) != null
    && !hasExplicitAngleFields;
  const max = otherCap
    ?? (!ambiguousMinMaxAngles ? finiteNumber(range.max) : null)
    ?? fallbackMax;
  if (!(max > 0)) return null;

  const arrayRange = [range.angles, range.angleRange, range.range, range.arc]
    .find((value): value is [number, number] => Array.isArray(value) && value.length >= 2
      && finiteNumber(value[0]) != null && finiteNumber(value[1]) != null);

  let minAngle: number;
  let maxAngle: number;
  let center: number;
  let halfAngle: number;

  const explicitMin = finiteNumber(range.minAngle) ?? (arrayRange ? finiteNumber(arrayRange[0]) : null);
  const explicitMax = finiteNumber(range.maxAngle) ?? (arrayRange ? finiteNumber(arrayRange[1]) : null);
  if (explicitMin != null && explicitMax != null) {
    minAngle = explicitMin;
    maxAngle = explicitMax;
    center = (minAngle + maxAngle) / 2;
    halfAngle = Math.abs(maxAngle - minAngle) / 2;
  } else {
    center = finiteNumber(range.center) ?? finiteNumber(range.angle)
      ?? finiteNumber(range.direction) ?? fallbackCenter;
    halfAngle = finiteNumber(range.halfAngle) ?? finiteNumber(range.tolerance)
      ?? finiteNumber(range.spread) ?? fallbackHalf;
    minAngle = center - halfAngle;
    maxAngle = center + halfAngle;
  }

  return { mode, minAngle, maxAngle, center, halfAngle, max };
}

function customBands(hold: Hold): ForceBand[] | null {
  const looseHold = hold as unknown as Loose;
  const profile = (hold.force ?? hold.forceProfile
    ?? looseHold.forceLimits ?? looseHold.forceRanges ?? looseHold.forces ?? looseHold.constraints) as
    Hold['force'] | Loose | undefined;

  if (Array.isArray(profile)) {
    const custom = profile as unknown as Array<Loose & { mode?: ForceMode }>;
    return custom
      .filter(item => item && (item.mode === 'push' || item.mode === 'pull'))
      .map(item => bandFromRange(item.mode as ForceMode, item,
        -90 + hold.angle, 35, grip[hold.kind].support))
      .filter((item): item is ForceBand => Boolean(item));
  }
  if (!profile && hold.pull == null && hold.push == null
    && hold.angleMin == null && hold.angleMax == null
    && looseHold.pullForce == null && looseHold.pushForce == null
    && looseHold.pullLimit == null && looseHold.pushLimit == null) return null;

  const result: ForceBand[] = [];
  const profileObject = (profile ?? {}) as Loose;
  const pull = profileObject.pull ?? hold.pull ?? looseHold.pullForce ?? looseHold.pullLimit;
  const push = profileObject.push ?? hold.push ?? looseHold.pushForce ?? looseHold.pushLimit;
  const genericModeSource = profileObject.mode ?? profileObject.type ?? profileObject.direction;
  const genericMode: ForceMode = genericModeSource === 'push' || genericModeSource === 'pull'
    ? genericModeSource
    : (hold.kind === 'step' ? 'push' : 'pull');
  const looksLikeGenericBand = finiteNumber(profileObject.max) != null
    || profileObject.angle != null || profileObject.angles != null
    || profileObject.angleRange != null || profileObject.range != null
    || profileObject.minAngle != null || profileObject.halfAngle != null;
  if (pull == null && push == null && looksLikeGenericBand) {
    const band = bandFromRange(genericMode, profileObject,
      -90 + hold.angle, 35, grip[hold.kind].support);
    if (band) result.push(band);
  }
  const arc = profileObject.arc as [number, number, number] | undefined;

  if (pull != null) {
    const band = bandFromRange('pull', pull, -90 + hold.angle, 35, grip[hold.kind].support);
    if (band) result.push(band);
  }
  if (push != null) {
    const band = bandFromRange('push', push, -90 + hold.angle, 35, grip[hold.kind].support);
    if (band) result.push(band);
  }
  if (arc) {
    const [minAngle, maxAngle, max] = arc;
    result.push({ mode: 'pull', minAngle, maxAngle, center: (minAngle + maxAngle) / 2,
      halfAngle: Math.abs(maxAngle - minAngle) / 2, max });
  }
  if (hold.angleMin != null || hold.angleMax != null) {
    const minAngle = hold.angleMin ?? (-90 + hold.angle - 30);
    const maxAngle = hold.angleMax ?? (-90 + hold.angle + 30);
    result.push({ mode: 'pull', minAngle, maxAngle, center: (minAngle + maxAngle) / 2,
      halfAngle: Math.abs(maxAngle - minAngle) / 2, max: grip[hold.kind].support });
  }
  return result;
}

/**
 * Permitted reaction-force arcs for a hold. Angles use the SVG coordinate
 * convention (0 = right, -90 = up, 90 = down).
 */
export function forceBands(hold: Hold): ForceBand[] {
  const custom = customBands(hold);
  if (custom && custom.length > 0) return custom;

  const support = grip[hold.kind].support;
  return (['pull', 'push'] as ForceMode[]).map(mode => {
    const preset = PRESETS[hold.kind][mode];
    const center = -90 + hold.angle;
    return {
      mode,
      center,
      halfAngle: preset.halfAngle,
      minAngle: center - preset.halfAngle,
      maxAngle: center + preset.halfAngle,
      max: Math.round(support * preset.capFactor * 100) / 100,
    } satisfies ForceBand;
  }).filter(band => band.max > 0);
}
