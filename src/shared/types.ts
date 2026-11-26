export type Limb = 'lh' | 'rh' | 'lf' | 'rf';
export type Contacts = Record<Limb, string>;
export type HoldKind = 'jug' | 'edge' | 'slope' | 'step';
export type ForceMode = 'push' | 'pull';

export interface Point {
  x: number;
  y: number;
}

/** Absolute reaction-force arc in screen-polar degrees: 0=right, -90=up. */
export interface ForceRange {
  max: number;
  minAngle?: number;
  maxAngle?: number;
  center?: number;
  halfAngle?: number;
}

export interface HoldForceProfile {
  push?: ForceRange | number;
  pull?: ForceRange | number;
  /** Alternative compact tuple: [minAngle, maxAngle, max]. */
  arc?: [number, number, number];
}

export interface Hold extends Point {
  id: string;
  kind: HoldKind;
  angle: number;
  force?: HoldForceProfile | ForceRange[];
  forceProfile?: HoldForceProfile | ForceRange[];
  push?: ForceRange | number;
  pull?: ForceRange | number;
  angleMin?: number;
  angleMax?: number;
}

export interface Route {
  id: string;
  name: string;
  grade: string;
  color: string;
  tilt: number;
  energy: number;
  start: Contacts;
  finish: string;
  holds: Hold[];
}

export interface Move {
  limb: Limb;
  target: string;
}

export type ConflictDirection =
  | 'up' | 'down' | 'left' | 'right'
  | 'clockwise' | 'counterclockwise'
  | 'stamina' | 'unknown';

export interface ForceBand {
  mode: ForceMode;
  minAngle: number;
  maxAngle: number;
  center: number;
  halfAngle: number;
  max: number;
}

export interface ForceModeAllocation {
  mode: ForceMode;
  fx: number;
  fy: number;
  magnitude: number;
  cap: number;
  utilization: number;
  occupancy: number;
}

export interface ForceAllocation {
  limb: Limb | null;
  holdId: string;
  kind: HoldKind;
  x: number;
  y: number;
  /** Hold position relative to the body centre. */
  rx: number;
  ry: number;
  /** Allocated reaction force acting on the climber. */
  fx: number;
  fy: number;
  magnitude: number;
  cap: number;
  utilization: number;
  occupancy: number;
  mode: ForceMode | 'idle';
  angle: number | null;
  released?: boolean;
  bands: ForceBand[];
  modeForces: ForceModeAllocation[];
}

export interface ForceConflict {
  direction: ConflictDirection;
  supportDirection: ConflictDirection;
  motionDirection: ConflictDirection;
  label: string;
  detail: string;
  residual?: Point;
  torque?: number;
}

export interface StaminaConstraint {
  remaining: number;
  required: number;
  effort: number;
  feasible: boolean;
}

export interface Balance {
  margin: number;
  span: number;
  feasible: boolean;
  center: Point;
  load: Point;
  resultant: Point;
  residual: Point;
  torque: number;
  torqueResidual: number;
  requiredTorque: number;
  rho: number;
  contacts: ForceAllocation[];
  /** Alias for callers that refer to the reproducible allocation directly. */
  allocation?: ForceAllocation[];
  forceAllocation?: ForceAllocation[];
  conflict: ForceConflict | null;
  conflictDirection?: ConflictDirection | null;
  allocationId: string;
  stamina?: StaminaConstraint;
  /** @deprecated Use contacts. Kept for older replay records. */
  forces?: ForceAllocation[];
}

export type Failure = 'reach' | 'support' | 'energy';

export interface MoveAdvice {
  move: Move;
  cost: number;
  margin: number;
  landingMargin: number;
  supportMargin: number;
  feasible: boolean;
  failure: Failure | null;
  label: string;
}

export interface Preview {
  move: Move;
  next: Contacts;
  cost: number;
  distance: number;
  reach: number;
  support: Balance;
  landing: Balance;
  advice?: MoveAdvice[];
  failure: Failure | null;
  conflict?: ForceConflict | null;
  conflictDirection?: ConflictDirection | null;
}

export interface ForceDiagramSnapshot {
  phase: 'departure' | 'landing' | 'current';
  title: string;
  balance: Balance;
}

export interface MoveRecord extends Preview {
  before: Contacts;
  energyBefore: number;
  energyAfter: number;
  forceDiagrams?: {
    departure: ForceDiagramSnapshot;
    landing: ForceDiagramSnapshot;
  };
  /** Singular alias for consumers looking for `forceDiagram`. */
  forceDiagram?: {
    departure: ForceDiagramSnapshot;
    landing: ForceDiagramSnapshot;
  };
  /** Alias kept for serialization consumers looking for diagrams. */
  diagrams?: {
    departure: ForceDiagramSnapshot;
    landing: ForceDiagramSnapshot;
  };
}

export interface Attempt {
  id: string;
  routeId: string;
  result: 'success' | 'fall';
  moves: MoveRecord[];
  at: number;
}
