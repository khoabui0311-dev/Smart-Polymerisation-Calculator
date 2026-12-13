import type { ActualRecord, Constraint, Formulation } from './types';
import { calculate, uid, nowIso, type CalculationResult } from './index';
import { describeConstraint } from './describe';
import { SCALE_FACTOR } from './solver';
import { fromBase, toBase } from './units';

/** Value of a constraint in the units the user sees (inverse of storage conversion). */
export function displayValue(c: Constraint): number {
  if (c.type === 'value' && c.displayUnit) {
    try {
      return fromBase(c.value, c.displayUnit);
    } catch {
      return c.value;
    }
  }
  if (c.type === 'ratio' && c.pair) return c.pair[0] / c.pair[1];
  return c.value;
}

export function withDisplayValue(c: Constraint, v: number): Constraint {
  if (c.type === 'value' && c.displayUnit) {
    try {
      return { ...c, value: toBase(v, c.displayUnit) };
    } catch {
      return { ...c, value: v };
    }
  }
  if (c.type === 'ratio' && c.pair) return { ...c, value: v, pair: [v, 1] };
  return { ...c, value: v };
}

export function linspace(start: number, end: number, steps: number): number[] {
  if (steps <= 1) return [start];
  return Array.from({ length: steps }, (_, i) => +(start + ((end - start) * i) / (steps - 1)).toPrecision(12));
}

export function parseValueList(text: string): number[] {
  return text
    .split(/[,;\s]+/)
    .map((x) => x.trim())
    .filter(Boolean)
    .map(Number)
    .filter((x) => Number.isFinite(x));
}

export interface SeriesMember {
  formulation: Formulation;
  value: number;
  result: CalculationResult;
}

/**
 * One-factor screening: copies of the reference formulation in which the value of one
 * constraint is varied. All other constraints are preserved unchanged.
 */
export function generateSeries(base: Formulation, constraintId: string, values: number[], namePrefix?: string): SeriesMember[] {
  const c = base.constraints.find((x) => x.id === constraintId);
  if (!c) throw new Error('Constraint not found in the reference formulation');
  const seriesId = uid('series');
  const label = describeConstraint(c, base);
  return values.map((v, i) => {
    const f: Formulation = structuredClone(base);
    f.id = uid('f');
    f.parentId = base.id;
    f.seriesId = seriesId;
    f.seriesLabel = `${label.replace(/=.*$/, '').trim()} = ${v}`;
    f.name = `${namePrefix ?? base.name} — S${String(i + 1).padStart(2, '0')}`;
    f.sampleId = base.sampleId ? `${base.sampleId}-S${String(i + 1).padStart(2, '0')}` : undefined;
    f.constraints = f.constraints.map((x) => (x.id === constraintId ? withDisplayValue(x, v) : x));
    f.actuals = [];
    f.history = [];
    f.revision = 0;
    f.createdAt = f.updatedAt = nowIso();
    return { formulation: f, value: v, result: calculate(f) };
  });
}

export { SCALE_FACTOR };

// ---------------------------------------------------------------------------------------
// Actual laboratory records

export interface ActualEvaluation {
  masses: number[];
  missing: string[];
  deviations: { lineId: string; name: string; target: number; actual?: number; abs?: number; rel?: number }[];
}

/** Resolve actual dispensed masses; unrecorded lines are reported, not assumed. */
export function actualMasses(f: Formulation, rec: ActualRecord, theoretical: number[]): ActualEvaluation {
  const missing: string[] = [];
  const deviations: ActualEvaluation['deviations'] = [];
  const masses = f.lines.map((l, j) => {
    const e = rec.entries.find((x) => x.lineId === l.id);
    const name = l.chemical.abbreviation || l.chemical.name;
    let m: number | undefined;
    if (e?.mass !== undefined && Number.isFinite(e.mass)) m = e.mass;
    else if (e?.volume !== undefined && Number.isFinite(e.volume)) {
      const rho = l.stock ? l.stock.solutionDensity : l.chemical.density;
      if (rho) m = e.volume * rho;
      else missing.push(`${name}: volume recorded but density unknown`);
    } else missing.push(`${name}: not recorded`);
    deviations.push({
      lineId: l.id,
      name,
      target: theoretical[j],
      actual: m,
      abs: m !== undefined ? m - theoretical[j] : undefined,
      rel: m !== undefined && theoretical[j] > 0 ? (m - theoretical[j]) / theoretical[j] : undefined,
    });
    return m ?? NaN;
  });
  return { masses, missing, deviations };
}

/** Formulation with the actual stock concentrations of a record applied (for re-evaluation). */
export function formulationWithActualStocks(f: Formulation, rec: ActualRecord): Formulation {
  const g = structuredClone(f);
  for (const l of g.lines) {
    const e = rec.entries.find((x) => x.lineId === l.id);
    if (e?.stockValue !== undefined && l.stock) l.stock.value = e.stockValue;
  }
  return g;
}

export function scaleFactorOf(c: Constraint): number {
  return c.type === 'ratio' ? SCALE_FACTOR[c.scale] : 1;
}
