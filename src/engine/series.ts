import type { ActualLineEntry, ActualRecord, Constraint, Formulation } from './types';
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

/** Formats a value would plausibly be written in inside a formulation name, most specific first. */
function valueSpellings(v: number): string[] {
  const out = new Set<string>();
  for (const d of [4, 3, 2, 1]) out.add(v.toFixed(d));
  out.add(String(+v.toPrecision(12)));
  return [...out].filter((x) => x !== '0' && x.length > 0);
}

/**
 * Name of a series member. If the reference name contains the reference value of the varied target
 * (e.g. "N–H/epoxide 0.90"), that number is replaced by the member's value in the same number of decimals,
 * so a name never states a value the formulation does not have. Otherwise "<name> — S0n".
 */
export function seriesMemberName(baseName: string, refValue: number, value: number, index: number): string {
  const tag = `S${String(index).padStart(2, '0')}`;
  for (const sp of valueSpellings(refValue)) {
    // whole-number match only (not part of a longer number)
    const re = new RegExp(`(^|[^0-9.,])${sp.replace('.', '[.,]')}(?![0-9])`);
    const m = baseName.match(re);
    if (m) {
      const dec = sp.includes('.') ? sp.split('.')[1].length : 0;
      const sep = m[0].includes(',') ? ',' : '.';
      const nv = (dec ? value.toFixed(dec) : String(+value.toPrecision(12))).replace('.', sep);
      return `${baseName.replace(re, `$1${nv}`)} — ${tag}`;
    }
  }
  return `${baseName} — ${tag}`;
}

/** Default series name: the reference name with the varied value replaced by the range, else "<name> — <variable> series". */
export function defaultSeriesName(baseName: string, refValue: number, values: number[], variable: string): string {
  if (!values.length) return `${baseName} — ${variable} series`;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  for (const sp of valueSpellings(refValue)) {
    const re = new RegExp(`(^|[^0-9.,])${sp.replace('.', '[.,]')}(?![0-9])`);
    if (re.test(baseName)) {
      const dec = sp.includes('.') ? sp.split('.')[1].length : 0;
      const fmt = (x: number) => (dec ? x.toFixed(dec) : String(+x.toPrecision(12)));
      return baseName.replace(re, `$1${fmt(lo)}–${fmt(hi)}`);
    }
  }
  return `${baseName} — ${variable} series`;
}

/** The varied quantity's name, from the constraint description ("N–H : Epoxide = 0.9" → "N–H : Epoxide"). */
export function seriesVariableName(c: Constraint, f: Formulation): string {
  return describeConstraint(c, f).replace(/\s*=.*$/, '').trim();
}

/**
 * One-factor screening: copies of the reference formulation in which the value of one
 * constraint is varied. All other constraints are preserved unchanged. All members share one new,
 * stable `seriesId`; the reference formulation and earlier series are never modified.
 */
export function generateSeries(base: Formulation, constraintId: string, values: number[], namePrefix?: string, seriesName?: string): SeriesMember[] {
  const c = base.constraints.find((x) => x.id === constraintId);
  if (!c) throw new Error('Constraint not found in the reference formulation');
  const seriesId = uid('series');
  const variable = seriesVariableName(c, base);
  const ref = displayValue(c);
  const name = seriesName?.trim() || defaultSeriesName(base.name, ref, values, variable);
  return values.map((v, i) => {
    const f: Formulation = structuredClone(base);
    f.id = uid('f');
    f.parentId = base.id;
    f.seriesId = seriesId;
    f.seriesName = name;
    f.seriesVariable = variable;
    f.seriesValue = v;
    f.seriesIndex = i + 1;
    f.seriesLabel = `${variable} = ${v}`;
    f.name = namePrefix ? `${namePrefix} — S${String(i + 1).padStart(2, '0')}` : seriesMemberName(base.name, ref, v, i + 1);
    f.sampleId = base.sampleId ? `${base.sampleId}-S${String(i + 1).padStart(2, '0')}` : undefined;
    f.constraints = f.constraints.map((x) => (x.id === constraintId ? withDisplayValue(x, v) : x));
    f.actuals = [];
    f.history = [];
    f.revision = 0;
    f.archived = undefined;
    f.createdAt = f.updatedAt = nowIso();
    return { formulation: f, value: v, result: calculate(f) };
  });
}

/**
 * Upgrade series fields of formulations saved by earlier versions (≤ 1.2): variable/value are parsed from
 * `seriesLabel` ("N–H : Epoxide = 1.2"); members without a `seriesId` get one derived from their parent and
 * variable so that they group together. Identifiers of formulations are never changed.
 */
export function migrateSeriesFields(fs: Formulation[]): Formulation[] {
  // members that lack a seriesId: derive a stable one per (parent, variable)
  return fs.map((f) => {
    if (!f.seriesLabel && !f.seriesId) return f;
    const g = { ...f };
    const m = f.seriesLabel?.match(/^(.*?)\s*=\s*([-+0-9.eE]+)\s*$/);
    if (m) {
      g.seriesVariable ??= m[1].trim();
      const v = Number(m[2]);
      if (g.seriesValue === undefined && Number.isFinite(v)) g.seriesValue = v;
    }
    if (!g.seriesId && f.seriesLabel) g.seriesId = `series_legacy_${f.parentId ?? 'none'}_${(g.seriesVariable ?? f.seriesLabel).replace(/[^A-Za-z0-9]+/g, '_')}`;
    if (!g.seriesIndex) {
      const t = f.name.match(/— S(\d+)\s*$/);
      if (t) g.seriesIndex = Number(t[1]);
    }
    if (!g.seriesName && g.seriesId) g.seriesName = f.name.replace(/\s*— S\d+\s*$/, '') + (g.seriesVariable ? ` — ${g.seriesVariable} series` : ' series');
    return g;
  });
}

// ---------------------------------------------------------------------------------------
// Recipe snapshot for laboratory records

/** A frozen copy of the recipe (chemicals with their properties, targets, reactions) for a lab record. */
export function recipeSnapshot(f: Formulation): NonNullable<ActualRecord['recipe']> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { history, actuals, ...rest } = f;
  return { revision: f.revision, capturedAt: nowIso(), snapshot: structuredClone(rest) };
}

/** The formulation a record must be evaluated against: its snapshot if present, else the current one. */
export function recordBasis(f: Formulation, rec: ActualRecord): Formulation {
  return rec.recipe ? { ...structuredClone(rec.recipe.snapshot), history: [], actuals: [] } : f;
}

/** Did the recipe change (chemicals, amounts/targets, reactions) since the record's snapshot was taken? */
export function recipeChangedSince(f: Formulation, rec: ActualRecord): boolean {
  if (!rec.recipe) return false;
  const pick = (x: Pick<Formulation, 'lines' | 'constraints' | 'reactions'>) => JSON.stringify([x.lines, x.constraints, x.reactions]);
  return pick(f) !== pick(rec.recipe.snapshot);
}

/**
 * Edit one lab record. A finalized record changes only by reopening it, and an ID that does not name exactly
 * one record changes nothing, so an edit can never reach a record other than the one shown.
 */
export function updateActualRecord(actuals: ActualRecord[], id: string, change: Partial<ActualRecord>): ActualRecord[] {
  const matches = actuals.filter((a) => a.id === id);
  if (matches.length !== 1 || (matches[0].status === 'final' && change.status !== 'draft')) return actuals;
  return actuals.map((a) => (a.id === id ? { ...a, ...change } : a));
}

/** Weighing summary: completion and acceptance are separate. */
export function weighingSummary(targets: number[], actual: (number | undefined)[], tolerancePct: number) {
  const n = targets.length;
  let weighed = 0;
  let within = 0;
  const out: number[] = [];
  targets.forEach((t, i) => {
    const a = actual[i];
    if (a === undefined || !Number.isFinite(a)) return;
    weighed++;
    const ok = t > 0 ? Math.abs(a - t) / t <= tolerancePct / 100 + 1e-12 : Math.abs(a - t) < 1e-12;
    if (ok) within++;
    else out.push(i);
  });
  return { total: n, weighed, within, outOfTolerance: out, complete: weighed === n, accepted: weighed === n && within === n };
}

export { SCALE_FACTOR };

// ---------------------------------------------------------------------------------------
// Actual laboratory records

/** A finalized record from before recipe snapshots: its targets are those of the current recipe and move with it. */
export const targetsNotFrozen = (rec: ActualRecord) => rec.status === 'final' && !rec.recipe;

/**
 * Amounts a record holds for materials that are no longer in its recipe. The record itself has no name for them. One is
 * given only if the saved versions of the formulation agree on it.
 */
export function removedMaterials(f: Formulation, rec: ActualRecord): (ActualLineEntry & { name?: string })[] {
  const lines = recordBasis(f, rec).lines;
  return rec.entries
    .filter((e) => !lines.some((l) => l.id === e.lineId) && (e.mass !== undefined || e.volume !== undefined))
    .map((e) => {
      const names = new Set(f.history.flatMap((h) => h.snapshot.lines.filter((l) => l.id === e.lineId).map((l) => l.chemical.name)));
      return { ...e, name: names.size === 1 ? [...names][0] : undefined };
    });
}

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
