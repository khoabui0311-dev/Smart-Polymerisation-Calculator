/**
 * Incremental row-echelon analysis of a linear system A·x = b.
 *
 * Rows are processed in their given order. Each new row is reduced against the rows already
 * accepted into the basis. If it reduces to zero coefficients it is either
 *   - redundant (right-hand side also reduces to ~0), or
 *   - contradictory (non-zero right-hand side remains).
 * Because the linear combination used for the reduction is tracked, the set of earlier rows
 * responsible for a contradiction/redundancy can be reported to the user.
 */

export interface RowOutcome {
  index: number;
  status: 'independent' | 'redundant' | 'contradictory';
  /** Indices of the original rows involved (including this row) for redundant/contradictory rows. */
  involved: number[];
}

export interface SystemAnalysis {
  rank: number;
  n: number;
  rows: RowOutcome[];
  consistent: boolean;
  /** Columns that are free (not determined) when rank < n. */
  freeColumns: number[];
  /** Columns whose value depends on a free column (also not determined). */
  undeterminedColumns: number[];
  /** Solution (only when consistent and rank === n). */
  solution?: number[];
}

interface BasisRow {
  pivot: number;
  coeffs: number[];
  rhs: number;
  combo: number[];
}

export function analyzeLinearSystem(A: number[][], b: number[], relTol = 1e-10): SystemAnalysis {
  const m = A.length;
  const n = m > 0 ? A[0].length : 0;
  const basis: BasisRow[] = [];
  const outcomes: RowOutcome[] = [];
  // Scale of the normalized right-hand sides, used for the consistency tolerance.
  const normRhs = A.map((row, i) => {
    const mx = Math.max(0, ...row.map(Math.abs));
    return mx > 0 ? Math.abs(b[i] / mx) : Math.abs(b[i]);
  });
  const rhsTol = 1e-8 * (1 + Math.max(0, ...normRhs));

  for (let i = 0; i < m; i++) {
    // Normalize the row so its largest coefficient is 1 (rows mix g, mol and eq scales).
    const maxAbs = Math.max(0, ...A[i].map(Math.abs));
    const scale = maxAbs > 0 ? 1 / maxAbs : 1;
    const row = A[i].map((v) => v * scale);
    let rhs = b[i] * scale;
    const combo = new Array(m).fill(0);
    combo[i] = scale;
    for (const br of basis) {
      const factor = row[br.pivot];
      if (factor !== 0) {
        for (let c = 0; c < n; c++) row[c] -= factor * br.coeffs[c];
        rhs -= factor * br.rhs;
        for (let r = 0; r < m; r++) combo[r] -= factor * br.combo[r];
      }
    }
    let pivot = -1;
    let best = relTol;
    for (let c = 0; c < n; c++) {
      if (Math.abs(row[c]) > best) {
        best = Math.abs(row[c]);
        pivot = c;
      }
    }
    if (pivot === -1) {
      const involved = combo
        .map((v, r) => [v, r] as const)
        .filter(([v]) => Math.abs(v) > 1e-12)
        .map(([, r]) => r);
      outcomes.push({
        index: i,
        status: Math.abs(rhs) <= rhsTol ? 'redundant' : 'contradictory',
        involved,
      });
      continue;
    }
    const p = row[pivot];
    for (let c = 0; c < n; c++) row[c] /= p;
    row[pivot] = 1;
    // Clean numerical noise
    for (let c = 0; c < n; c++) if (Math.abs(row[c]) < relTol) row[c] = 0;
    rhs /= p;
    for (let r = 0; r < m; r++) combo[r] /= p;
    basis.push({ pivot, coeffs: row, rhs, combo });
    outcomes.push({ index: i, status: 'independent', involved: [i] });
  }

  const pivots = new Set(basis.map((r) => r.pivot));
  const freeColumns = [...Array(n).keys()].filter((c) => !pivots.has(c));
  const consistent = !outcomes.some((o) => o.status === 'contradictory');

  // Determine which pivot columns depend on free columns (back-substitution dependency tracking).
  const dependsOnFree = new Set<number>(freeColumns);
  for (let k = basis.length - 1; k >= 0; k--) {
    const br = basis[k];
    for (let c = 0; c < n; c++) {
      if (c !== br.pivot && br.coeffs[c] !== 0 && dependsOnFree.has(c)) {
        dependsOnFree.add(br.pivot);
        break;
      }
    }
  }

  let solution: number[] | undefined;
  if (consistent && basis.length === n) {
    const x = new Array(n).fill(0);
    for (let k = basis.length - 1; k >= 0; k--) {
      const br = basis[k];
      let v = br.rhs;
      for (let c = 0; c < n; c++) if (c !== br.pivot && br.coeffs[c] !== 0) v -= br.coeffs[c] * x[c];
      x[br.pivot] = v;
    }
    solution = x;
  }

  return {
    rank: basis.length,
    n,
    rows: outcomes,
    consistent,
    freeColumns,
    undeterminedColumns: [...dependsOnFree].sort((a, b) => a - b),
    solution,
  };
}
