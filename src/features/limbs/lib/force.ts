import { angleVector, round, stableHash } from '../../../shared/geometry';
import { maximize, type LPConstraint } from '../../../shared/lp';
import type {
  Balance, ConflictDirection, ForceAllocation, ForceBand, ForceConflict,
  ForceModeAllocation, Point, Route,
} from '../../../shared/types';
import { holdAt } from '../../wall/lib/holds';
import { forceBands } from './forceProfile';

const SAMPLES_PER_BAND = 9;
const TORQUE_SCALE = 82;

export interface ForceAnchorInput {
  limb: ForceAllocation['limb'];
  holdId: string;
  x: number;
  y: number;
  released?: boolean;
}

export interface SolveForcesOptions {
  center: Point;
  anchors: ForceAnchorInput[];
  /** External load on the body, e.g. gravity. Positive y points down. */
  load: Point;
  span: number;
  requiredTorque?: number;
}

interface PreparedAnchor {
  input: ForceAnchorInput;
  kind: ForceAllocation['kind'];
  rx: number;
  ry: number;
  bands: ForceBand[];
}

interface Choice {
  anchorIndex: number;
  band: ForceBand;
  start: number;
  vertices: Point[];
}

interface ChoiceResult {
  feasible: boolean;
  rho: number;
  values: number[];
  choice: Choice[];
  deficit: number;
  residual: Point;
  resultant: Point;
  torque: number;
  torqueResidual: number;
  totalEffort: number;
}

const directionText: Record<ConflictDirection, string> = {
  up: '向上',
  down: '向下',
  left: '向左',
  right: '向右',
  clockwise: '顺时针',
  counterclockwise: '逆时针',
  stamina: '体力',
  unknown: '方向不明',
};

const opposite: Record<'up' | 'down' | 'left' | 'right' | 'clockwise' | 'counterclockwise',
  'up' | 'down' | 'left' | 'right' | 'clockwise' | 'counterclockwise'> = {
  up: 'down', down: 'up', left: 'right', right: 'left',
  clockwise: 'counterclockwise', counterclockwise: 'clockwise',
};

function makeConflict(residual: Point, torqueResidual: number): ForceConflict {
  const xDeficit = Math.abs(residual.x);
  const yDeficit = Math.abs(residual.y);
  const torqueDeficit = Math.abs(torqueResidual) / TORQUE_SCALE;

  let supportDirection: ForceConflict['supportDirection'] = 'unknown';
  if (yDeficit >= xDeficit && yDeficit >= torqueDeficit) {
    supportDirection = residual.y < 0 ? 'up' : 'down';
  } else if (xDeficit >= torqueDeficit) {
    supportDirection = residual.x < 0 ? 'left' : 'right';
  } else {
    supportDirection = torqueResidual < 0 ? 'counterclockwise' : 'clockwise';
  }

  const motionDirection = opposite[supportDirection as keyof typeof opposite];
  const supportText = directionText[supportDirection];
  const motionText = directionText[motionDirection];

  return {
    direction: supportDirection,
    supportDirection,
    motionDirection,
    label: `${supportText}支撑不足`,
    detail: torqueDeficit > xDeficit && torqueDeficit > yDeficit
      ? `接触点无法提供足够的${supportText}力矩，身体将${motionText}翻转（力矩残差 ${round(torqueResidual, 1)}）。`
      : `现有岩点角度和上限无法补齐${supportText}合力，身体会向${motionText}失衡（合力残差 ${round(residual.x, 2)}, ${round(residual.y, 2)}）。`,
    residual: { x: round(residual.x, 3), y: round(residual.y, 3) },
    torque: round(torqueResidual, 2),
  };
}

function sampleVertices(band: ForceBand): Point[] {
  const vertices: Point[] = [];
  for (let sample = 0; sample < SAMPLES_PER_BAND; sample += 1) {
    const ratio = sample / (SAMPLES_PER_BAND - 1);
    const angle = band.minAngle + (band.maxAngle - band.minAngle) * ratio;
    vertices.push(angleVector(angle, band.max));
  }
  return vertices;
}

interface PathChoice {
  anchorIndex: number;
  band: ForceBand;
}

function enumerateChoices(prepared: PreparedAnchor[]): Choice[][] {
  const active = prepared
    .map((anchor, anchorIndex) => ({ anchor, anchorIndex }))
    .filter(item => !item.anchor.input.released && item.anchor.bands.length > 0);

  let paths: PathChoice[][] = [[]];
  for (const { anchorIndex, anchor } of active) {
    const next: PathChoice[][] = [];
    for (const existing of paths) {
      anchor.bands.slice(0, 3).forEach(band => {
        next.push([...existing, { anchorIndex, band }]);
      });
    }
    paths = next;
  }

  return paths.map(path => path.map((item, index) => ({
    ...item,
    start: index * SAMPLES_PER_BAND,
    vertices: sampleVertices(item.band),
  })));
}

function buildEqualities(choice: Choice[], variableCount: number, load: Point,
  requiredTorque: number, prepared: PreparedAnchor[]): LPConstraint[] {
  const fx = new Array<number>(variableCount).fill(0);
  const fy = new Array<number>(variableCount).fill(0);
  const tau = new Array<number>(variableCount).fill(0);

  for (const item of choice) {
    const anchor = prepared[item.anchorIndex];
    item.vertices.forEach((vertex, sample) => {
      const index = item.start + sample;
      fx[index] = vertex.x;
      fy[index] = vertex.y;
      tau[index] = (anchor.rx * vertex.y - anchor.ry * vertex.x) / TORQUE_SCALE;
    });
  }

  return [
    { coeffs: fx, op: '=', rhs: -load.x },
    { coeffs: fy, op: '=', rhs: -load.y },
    { coeffs: tau, op: '=', rhs: requiredTorque / TORQUE_SCALE },
  ];
}

function blockConstraints(choice: Choice[], variableCount: number, withRho: boolean): LPConstraint[] {
  const constraints: LPConstraint[] = [];
  const rhoIndex = variableCount - 1;
  for (const item of choice) {
    const physical = new Array<number>(variableCount).fill(0);
    for (let j = 0; j < SAMPLES_PER_BAND; j += 1) physical[item.start + j] = 1;
    constraints.push({ coeffs: physical, op: '<=', rhs: 1 });

    if (withRho) {
      const occupancy = new Array<number>(variableCount).fill(0);
      for (let j = 0; j < SAMPLES_PER_BAND; j += 1) occupancy[item.start + j] = 1;
      occupancy[rhoIndex] = -1;
      constraints.push({ coeffs: occupancy, op: '<=', rhs: 0 });
    }
  }
  return constraints;
}

function evaluateChoice(choice: Choice[], prepared: PreparedAnchor[], load: Point,
  requiredTorque: number): ChoiceResult {
  const lambdaCount = choice.length * SAMPLES_PER_BAND;
  const strictVariableCount = lambdaCount + 1;
  const equalities = buildEqualities(choice, strictVariableCount, load, requiredTorque, prepared);
  const strictConstraints = [
    ...equalities,
    ...blockConstraints(choice, strictVariableCount, true),
  ];
  const objective = new Array<number>(strictVariableCount).fill(0);
  objective[lambdaCount] = -1;
  const strict = maximize(objective, strictConstraints);

  if (strict.feasible && !strict.unbounded) {
    let rho = Math.max(0, Math.min(1, -strict.objective));
    let values = strict.x.slice(0, lambdaCount);

    const canonicalConstraints = [
      ...equalities.map(constraint => ({ ...constraint, coeffs: constraint.coeffs.slice() })),
      ...blockConstraints(choice, strictVariableCount, true),
    ];
    const rhoCeiling = new Array<number>(strictVariableCount).fill(0);
    rhoCeiling[lambdaCount] = 1;
    canonicalConstraints.push({ coeffs: rhoCeiling, op: '<=', rhs: rho + 2e-4 });
    const canonicalObjective = new Array<number>(strictVariableCount).fill(0);
    for (let i = 0; i < lambdaCount; i += 1) canonicalObjective[i] = -1;
    const canonical = maximize(canonicalObjective, canonicalConstraints);
    if (canonical.feasible && !canonical.unbounded) {
      values = canonical.x.slice(0, lambdaCount);
      rho = Math.max(rho, canonical.x[lambdaCount] ?? rho);
    }

    const checked = inspectValues(choice, values, prepared, load, requiredTorque);
    if (Math.hypot(checked.residual.x, checked.residual.y) <= 2e-3
      && Math.abs(checked.torqueResidual) <= 0.22) {
      return { feasible: true, rho, values, choice, deficit: 0, ...checked };
    }
  }

  // Elastic relaxation for this push/pull mode combination.
  const elasticVariables = lambdaCount + 6;
  const elasticEqualities = buildEqualities(choice, elasticVariables, load, requiredTorque, prepared)
    .map(constraint => ({ ...constraint, coeffs: constraint.coeffs.slice() }));
  const [xRow, yRow, tauRow] = elasticEqualities;
  xRow.coeffs[lambdaCount] = 1;
  xRow.coeffs[lambdaCount + 1] = -1;
  yRow.coeffs[lambdaCount + 2] = 1;
  yRow.coeffs[lambdaCount + 3] = -1;
  tauRow.coeffs[lambdaCount + 4] = 1;
  tauRow.coeffs[lambdaCount + 5] = -1;

  const physical = blockConstraints(choice, lambdaCount, false)
    .map(constraint => ({ ...constraint, coeffs: constraint.coeffs.concat(new Array(6).fill(0)) }));
  const elasticObjective = new Array<number>(elasticVariables).fill(-0.0001);
  for (let i = lambdaCount; i < elasticVariables; i += 1) elasticObjective[i] = -1;
  const elastic = maximize(elasticObjective, [...elasticEqualities, ...physical]);
  const values = elastic.feasible ? elastic.x.slice(0, lambdaCount) : new Array(lambdaCount).fill(0);
  const checked = inspectValues(choice, values, prepared, load, requiredTorque);
  const deficit = Math.max(
    Math.abs(checked.residual.x),
    Math.abs(checked.residual.y),
    Math.abs(checked.torqueResidual) / TORQUE_SCALE,
  );
  return { feasible: false, rho: 1, values, choice, deficit, ...checked };
}

function inspectValues(choice: Choice[], values: number[], prepared: PreparedAnchor[],
  load: Point, requiredTorque: number) {
  const forces = prepared.map(() => ({ x: 0, y: 0, torque: 0, effort: 0 }));
  for (const item of choice) {
    let fx = 0;
    let fy = 0;
    let occupancy = 0;
    item.vertices.forEach((vertex, sample) => {
      const weight = Math.max(0, values[item.start + sample] ?? 0);
      fx += weight * vertex.x;
      fy += weight * vertex.y;
      occupancy += weight;
    });
    const anchor = prepared[item.anchorIndex];
    forces[item.anchorIndex].x += fx;
    forces[item.anchorIndex].y += fy;
    forces[item.anchorIndex].torque += anchor.rx * fy - anchor.ry * fx;
    forces[item.anchorIndex].effort += occupancy;
  }

  const resultant = forces.reduce((sum, item) => ({ x: sum.x + item.x, y: sum.y + item.y }), { x: 0, y: 0 });
  const torque = forces.reduce((sum, item) => sum + item.torque, 0);
  const residual = { x: -load.x - resultant.x, y: -load.y - resultant.y };
  const torqueResidual = requiredTorque - torque;
  const totalEffort = forces.reduce((sum, item) => sum + item.effort, 0);
  return { resultant, torque, residual, torqueResidual, totalEffort };
}

function buildAllocations(prepared: PreparedAnchor[], result: ChoiceResult): ForceAllocation[] {
  const forceByAnchor = new Map<number, { fx: number; fy: number; occupancy: number;
    modeForces: ForceModeAllocation[] }>();

  for (const item of result.choice) {
    let fx = 0;
    let fy = 0;
    let occupancy = 0;
    item.vertices.forEach((vertex, sample) => {
      const weight = Math.max(0, result.values[item.start + sample] ?? 0);
      fx += weight * vertex.x;
      fy += weight * vertex.y;
      occupancy += weight;
    });
    const magnitude = Math.hypot(fx, fy);
    const modeForce: ForceModeAllocation = {
      mode: item.band.mode,
      fx: round(fx, 5),
      fy: round(fy, 5),
      magnitude: round(magnitude, 5),
      cap: item.band.max,
      utilization: round(Math.min(1, magnitude / item.band.max), 4),
      occupancy: round(occupancy, 4),
    };
    const existing = forceByAnchor.get(item.anchorIndex) ?? {
      fx: 0, fy: 0, occupancy: 0, modeForces: [],
    };
    existing.fx += fx;
    existing.fy += fy;
    existing.occupancy = Math.max(existing.occupancy, occupancy);
    existing.modeForces.push(modeForce);
    forceByAnchor.set(item.anchorIndex, existing);
  }

  return prepared.map((anchor, index) => {
    const solved = forceByAnchor.get(index);
    const fx = solved?.fx ?? 0;
    const fy = solved?.fy ?? 0;
    const magnitude = Math.hypot(fx, fy);
    const cap = Math.max(...anchor.bands.map(band => band.max), 0);
    const dominant = solved?.modeForces[0];
    return {
      limb: anchor.input.limb,
      holdId: anchor.input.holdId,
      kind: anchor.kind,
      x: anchor.input.x,
      y: anchor.input.y,
      rx: round(anchor.rx, 2),
      ry: round(anchor.ry, 2),
      fx: round(fx, 4),
      fy: round(fy, 4),
      magnitude: round(magnitude, 4),
      cap,
      utilization: dominant ? dominant.utilization : 0,
      occupancy: round(solved?.occupancy ?? 0, 4),
      mode: dominant && dominant.magnitude > 0.02 ? dominant.mode : 'idle',
      angle: dominant && dominant.magnitude > 0.02
        ? round(Math.atan2(dominant.fy, dominant.fx) * 180 / Math.PI, 1) : null,
      released: anchor.input.released,
      bands: anchor.bands,
      modeForces: solved?.modeForces ?? anchor.bands.map(band => ({
        mode: band.mode, fx: 0, fy: 0, magnitude: 0, cap: band.max, utilization: 0, occupancy: 0,
      })),
    } satisfies ForceAllocation;
  });
}

export function solveForceSystem(route: Route, options: SolveForcesOptions): Balance {
  const { center, load, span, requiredTorque = 0 } = options;
  const prepared: PreparedAnchor[] = options.anchors.map(input => {
    const hold = holdAt(route, input.holdId);
    return {
      input,
      kind: hold.kind,
      rx: input.x - center.x,
      ry: input.y - center.y,
      bands: forceBands(hold),
    };
  });

  const choices = enumerateChoices(prepared);
  const results = choices.map(choice => evaluateChoice(choice, prepared, load, requiredTorque));
  const feasibleResults = results.filter(result => result.feasible);
  const best = (feasibleResults.length > 0 ? feasibleResults : results)
    .sort((a, b) => {
      if (a.feasible !== b.feasible) return a.feasible ? -1 : 1;
      if (!a.feasible && Math.abs(a.deficit - b.deficit) > 1e-6) return a.deficit - b.deficit;
      if (Math.abs(a.rho - b.rho) > 1e-6) return a.rho - b.rho;
      if (Math.abs(a.totalEffort - b.totalEffort) > 1e-6) return a.totalEffort - b.totalEffort;
      return stableHash(JSON.stringify(a.choice.map(c => [c.anchorIndex, c.band.mode])))
        .localeCompare(stableHash(JSON.stringify(b.choice.map(c => [c.anchorIndex, c.band.mode]))));
    })[0];

  const contacts = buildAllocations(prepared, best);

  const { resultant, torque, residual, torqueResidual } = best;
  let conflict: ForceConflict | null = null;
  if (!best.feasible) conflict = makeConflict(residual, torqueResidual);

  const signature = contacts
    .map(item => `${item.limb ?? 'released'}:${item.holdId}:${item.fx.toFixed(2)},${item.fy.toFixed(2)}:${item.mode}`)
    .join('|');
  const allocationId = `force-${stableHash(signature)}`;
  const margin = best.feasible
    ? round(Math.max(0, (1 - best.rho) * 4.2), 1)
    : -round(Math.max(0.25, best.deficit * 2.1), 1);

  const result: Balance = {
    margin,
    span: Math.round(span),
    feasible: best.feasible,
    center: { x: round(center.x, 1), y: round(center.y, 1) },
    load: { x: round(load.x, 3), y: round(load.y, 3) },
    resultant: { x: round(resultant.x, 3), y: round(resultant.y, 3) },
    residual: { x: round(residual.x, 4), y: round(residual.y, 4) },
    torque: round(torque, 2),
    torqueResidual: round(torqueResidual, 3),
    requiredTorque,
    rho: round(best.rho, 4),
    contacts,
    conflict,
    conflictDirection: conflict?.direction ?? null,
    allocationId,
  };
  Object.defineProperty(result, 'forces', { value: contacts, enumerable: false, configurable: true });
  Object.defineProperty(result, 'allocation', { value: contacts, enumerable: false, configurable: true });
  Object.defineProperty(result, 'forceAllocation', { value: contacts, enumerable: false, configurable: true });
  return result;
}
