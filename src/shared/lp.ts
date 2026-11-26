/**
 * Small deterministic two-phase simplex solver used by the force allocator.
 * It only needs to handle a few dozen non-negative variables and constraints.
 */
export type LPOperator = '<=' | '=' | '>=';

export interface LPConstraint {
  coeffs: number[];
  op: LPOperator;
  rhs: number;
}

export interface LPResult {
  feasible: boolean;
  unbounded: boolean;
  x: number[];
  objective: number;
}

const EPS = 1e-9;
const FEAS_EPS = 1e-7;

function pivot(tableau: number[][], basis: number[], leave: number, enter: number) {
  const row = tableau[leave];
  const pivotValue = row[enter];
  for (let j = 0; j < row.length; j += 1) row[j] /= pivotValue;

  for (let i = 0; i < tableau.length; i += 1) {
    if (i === leave) continue;
    const factor = tableau[i][enter];
    if (Math.abs(factor) < EPS) continue;
    for (let j = 0; j < row.length; j += 1) {
      tableau[i][j] -= factor * row[j];
    }
  }
  basis[leave] = enter;
}

function runSimplex(tableau: number[][], basis: number[], objectiveRow: number, maxColumn: number) {
  const rhsColumn = tableau[0].length - 1;
  const rows = tableau.length - 1;

  for (let iteration = 0; iteration < 500; iteration += 1) {
    let enter = -1;
    for (let j = 0; j <= maxColumn; j += 1) {
      if (tableau[objectiveRow][j] < -EPS) {
        enter = j;
        break; // Bland: first/lowest-index favourable column.
      }
    }
    if (enter === -1) return 'optimal' as const;

    let leave = -1;
    let bestRatio = Number.POSITIVE_INFINITY;
    for (let i = 0; i < rows; i += 1) {
      const coefficient = tableau[i][enter];
      if (coefficient <= EPS) continue;
      const ratio = tableau[i][rhsColumn] / coefficient;
      if (ratio < -FEAS_EPS) continue;
      if (leave === -1 || ratio < bestRatio - FEAS_EPS
        || (Math.abs(ratio - bestRatio) <= FEAS_EPS && basis[i] < basis[leave])) {
        leave = i;
        bestRatio = ratio;
      }
    }
    if (leave === -1) return 'unbounded' as const;
    pivot(tableau, basis, leave, enter);
  }
  return 'iteration-limit' as const;
}

export function maximize(objective: number[], constraints: LPConstraint[]): LPResult {
  const variableCount = objective.length;
  const constraintCount = constraints.length;
  // Original vars + one slack/surplus column per row + one artificial per row.
  const totalColumns = variableCount + constraintCount * 2;
  const rhsColumn = totalColumns;
  const tableau = Array.from({ length: constraintCount + 1 },
    () => new Array<number>(rhsColumn + 1).fill(0));
  const basis = new Array<number>(constraintCount).fill(-1);
  const artificialColumns: number[] = [];

  for (let i = 0; i < constraintCount; i += 1) {
    let coeffs = constraints[i].coeffs.slice();
    let { op, rhs } = constraints[i];
    if (coeffs.length !== variableCount) {
      throw new Error(`LP 约束系数数量与变量数量不一致: ${coeffs.length} !== ${variableCount}`);
    }

    if (rhs < 0) {
      rhs = -rhs;
      coeffs = coeffs.map(value => -value);
      op = op === '<=' ? '>=' : op === '>=' ? '<=' : '=';
    }

    const auxiliaryColumn = variableCount + i;
    const artificialColumn = variableCount + constraintCount + i;
    coeffs.forEach((value, j) => { tableau[i][j] = value; });
    tableau[i][rhsColumn] = rhs;

    if (op === '<=') {
      tableau[i][auxiliaryColumn] = 1;
      basis[i] = auxiliaryColumn;
    } else if (op === '>=') {
      tableau[i][auxiliaryColumn] = -1;
      tableau[i][artificialColumn] = 1;
      basis[i] = artificialColumn;
      artificialColumns.push(artificialColumn);
    } else {
      tableau[i][artificialColumn] = 1;
      basis[i] = artificialColumn;
      artificialColumns.push(artificialColumn);
    }
  }

  // Phase I: maximise -sum(artificial variables).
  const phaseRow = constraintCount;
  for (const column of artificialColumns) tableau[phaseRow][column] = 1;
  for (let i = 0; i < constraintCount; i += 1) {
    if (!artificialColumns.includes(basis[i])) continue;
    const factor = tableau[phaseRow][basis[i]];
    if (Math.abs(factor) < EPS) continue;
    for (let j = 0; j <= rhsColumn; j += 1) {
      tableau[phaseRow][j] -= factor * tableau[i][j];
    }
  }

  const phaseOneState = runSimplex(tableau, basis, phaseRow, totalColumns - 1);
  if (phaseOneState === 'iteration-limit' || tableau[phaseRow][rhsColumn] < -1e-6) {
    return { feasible: false, unbounded: false, x: objective.map(() => 0), objective: Number.NaN };
  }

  // Phase II objective row. Artificial columns are present but forbidden as entrants.
  tableau[phaseRow].fill(0);
  for (let j = 0; j < variableCount; j += 1) tableau[phaseRow][j] = -objective[j];
  for (let i = 0; i < constraintCount; i += 1) {
    const basic = basis[i];
    const factor = tableau[phaseRow][basic];
    if (Math.abs(factor) < EPS) continue;
    for (let j = 0; j <= rhsColumn; j += 1) {
      tableau[phaseRow][j] -= factor * tableau[i][j];
    }
  }

  const allowedLastColumn = variableCount + constraintCount - 1;
  const state = runSimplex(tableau, basis, phaseRow, allowedLastColumn);
  const x = new Array<number>(variableCount).fill(0);
  for (let i = 0; i < constraintCount; i += 1) {
    const basic = basis[i];
    if (basic >= 0 && basic < variableCount) {
      x[basic] = Math.max(0, tableau[i][rhsColumn]);
    }
  }

  return {
    feasible: state !== 'iteration-limit',
    unbounded: state === 'unbounded',
    x,
    objective: tableau[phaseRow][rhsColumn],
  };
}
