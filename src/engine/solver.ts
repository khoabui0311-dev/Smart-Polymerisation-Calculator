import type { Basis, Constraint, Formulation, Quantity, Selector } from './types';
import { computeLineCoefficients, groupEqPerGram, materialPropertyErrors, reactionContext, type LineCoefficients } from './coefficients';
import type { ReactionModel } from './reactions';
import { analyzeLinearSystem } from './linalg';
import { describeConstraint } from './describe';

export type Severity = 'error' | 'warning' | 'info';

export interface Diagnostic {
  severity: Severity;
  code: string;
  message: string;
  constraintIds?: string[];
  lineIds?: string[];
}

export const BASIS_LABEL: Record<Basis, string> = {
  total: 'total formulation',
  reactive: 'reactive components',
  solids: 'dry solids (non-volatile)',
  resin: 'resin / rubber (phr reference)',
  solvent: 'solvent / volatile carrier',
  retained: 'theoretical retained dry mass',
};

export const SCALE_FACTOR: Record<'ratio' | 'percent' | 'phr' | 'per_L', number> = {
  ratio: 1,
  percent: 0.01,
  phr: 0.01,
  per_L: 1e-3, // mol/L → mol/mL (volumes are in mL internally)
};

/** Coefficient of `quantity` for a line, per gram dispensed. */
function lineQuantityCoef(
  lc: LineCoefficients,
  q: Quantity,
  scope?: { reactionId?: string; side?: 'A' | 'B' | 'AB' },
): { value?: number; missing?: string } {
  switch (q) {
    case 'mass':
      return { value: 1 };
    case 'activeMass':
      return { value: lc.activeFraction };
    case 'solidsMass':
      return { value: lc.basis.solids };
    case 'retainedMass':
      return Number.isFinite(lc.basis.retained)
        ? { value: lc.basis.retained }
        : { missing: `stated reaction extent for the byproduct of "${lc.name}" (set it on the reaction subsystem)` };
    case 'volume':
      return lc.mLPerGram !== undefined ? { value: lc.mLPerGram } : { missing: `density of "${lc.name}"` };
    case 'moles':
      return lc.molPerGram !== undefined ? { value: lc.molPerGram } : { missing: `molar mass of "${lc.name}"` };
    case 'eq': {
      const ids = scope?.reactionId ? [scope.reactionId] : Object.keys(lc.rx);
      let total = 0;
      for (const id of ids) {
        const rc = lc.rx[id];
        if (!rc) continue;
        const side = scope?.side ?? 'AB';
        const parts: (number | undefined)[] = [];
        if (side !== 'B') parts.push(rc.eqA, rc.eqPoly);
        if (side !== 'A') parts.push(rc.eqB, rc.eqCta);
        if (parts.some((x) => x === undefined)) return { missing: `functional group content of "${lc.name}"` };
        total += parts.reduce<number>((a, b) => a + (b ?? 0), 0);
      }
      return { value: total };
    }
  }
}

/**
 * Expand a selector into per-line coefficients for a quantity (per gram dispensed).
 */
export function selectorVector(
  sel: Selector,
  q: Quantity,
  coefs: LineCoefficients[],
  f: Formulation,
): { vec?: number[]; missing?: string[] } {
  const vec = new Array(coefs.length).fill(0);
  const missing: string[] = [];
  coefs.forEach((lc, j) => {
    const line = f.lines[j];
    let include = false;
    let scope: { reactionId?: string; side?: 'A' | 'B' | 'AB' } | undefined;
    switch (sel.type) {
      case 'line':
        include = lc.lineId === sel.lineId;
        break;
      case 'lines':
        include = sel.lineIds.includes(lc.lineId);
        break;
      case 'basis':
        include = lc.basis[sel.basis] > 0 || (sel.basis === 'retained' && lc.basis.solids > 0);
        break;
      case 'side': {
        const rc = lc.rx[sel.reactionId];
        include = !!rc && (sel.side === 'A' ? rc.onA : sel.side === 'B' ? rc.onB : rc.onA || rc.onB);
        scope = { reactionId: sel.reactionId, side: sel.side };
        break;
      }
      case 'reaction':
        include = !!lc.rx[sel.reactionId];
        scope = { reactionId: sel.reactionId };
        break;
      case 'group':
        include = (!sel.lineIds || sel.lineIds.includes(lc.lineId)) && line.chemical.groups.some((g) => g.group === sel.group);
        break;
    }
    if (!include) return;
    if (sel.type === 'group') {
      if (q === 'eq') {
        const g = groupEqPerGram(line, lc, sel.group);
        if (g.eq === undefined) missing.push(`content of ${sel.group.replace(/_/g, ' ')} in "${lc.name}"`);
        else vec[j] = g.eq;
        return;
      }
    }
    if (sel.type === 'basis') {
      if (q === 'mass') {
        vec[j] = sel.basis === 'retained' ? NaN : lc.basis[sel.basis];
        if (sel.basis !== 'retained') return;
        const c = lineQuantityCoef(lc, 'retainedMass');
        if (c.missing) missing.push(c.missing);
        else vec[j] = c.value!;
        return;
      }
      if (q === 'solidsMass' || q === 'retainedMass') {
        const c = lineQuantityCoef(lc, q);
        if (c.missing) missing.push(c.missing);
        else vec[j] = sel.basis === 'solvent' ? 0 : c.value!;
        return;
      }
      // Non-mass quantities of a basis count the chemical itself if it belongs to the basis.
      if (!lc.soluteIn[sel.basis]) return;
      if (q === 'volume' && lc.basis[sel.basis] < 1 && sel.basis !== 'total') {
        missing.push(`volume of the ${BASIS_LABEL[sel.basis]} part of "${lc.name}" (solution/dispersion volumes are not separable)`);
        return;
      }
    }
    if ((sel.type === 'side' || sel.type === 'reaction') && q === 'mass') {
      vec[j] = lc.basis.solids; // non-volatile mass of the participating line
      return;
    }
    const c = lineQuantityCoef(lc, q, scope);
    if (c.missing) missing.push(c.missing);
    else vec[j] = c.value!;
  });
  return missing.length ? { missing } : { vec };
}

export interface CompiledRow {
  constraintId: string;
  coeffs: number[];
  rhs: number;
}

export function compileConstraints(
  f: Formulation,
  coefs: LineCoefficients[],
): { rows: CompiledRow[]; diagnostics: Diagnostic[] } {
  const rows: CompiledRow[] = [];
  const diagnostics: Diagnostic[] = [];
  const lineIds = new Set(f.lines.map((l) => l.id));
  for (const c of f.constraints) {
    const refsLines = (s: Selector) =>
      s.type === 'line' ? [s.lineId] : s.type === 'lines' ? s.lineIds : s.type === 'group' ? s.lineIds ?? [] : [];
    const refs = c.type === 'value' ? refsLines(c.target) : [...refsLines(c.num), ...refsLines(c.den)];
    const dangling = refs.filter((id) => !lineIds.has(id));
    if (dangling.length) {
      diagnostics.push({
        severity: 'error',
        code: 'dangling',
        message: `Constraint "${describeConstraint(c, f)}" refers to a component that is no longer in the formulation.`,
        constraintIds: [c.id],
      });
      continue;
    }
    if (!Number.isFinite(c.value)) {
      diagnostics.push({ severity: 'error', code: 'nan', message: `Constraint "${describeConstraint(c, f)}" has no valid value.`, constraintIds: [c.id] });
      continue;
    }
    if (c.type === 'value') {
      const v = selectorVector(c.target, c.quantity, coefs, f);
      if (!v.vec) {
        diagnostics.push({
          severity: 'error',
          code: 'missing-property',
          message: `Cannot apply "${describeConstraint(c, f)}": ${[...new Set(v.missing)].join(', ')} is unknown.`,
          constraintIds: [c.id],
        });
        continue;
      }
      if (c.value < 0) {
        diagnostics.push({ severity: 'error', code: 'negative-value', message: `"${describeConstraint(c, f)}" must not be negative.`, constraintIds: [c.id] });
        continue;
      }
      rows.push({ constraintId: c.id, coeffs: v.vec, rhs: c.value });
    } else {
      const num = selectorVector(c.num, c.numQuantity, coefs, f);
      const den = selectorVector(c.den, c.denQuantity, coefs, f);
      if (!num.vec || !den.vec) {
        diagnostics.push({
          severity: 'error',
          code: 'missing-property',
          message: `Cannot apply "${describeConstraint(c, f)}": ${[...new Set([...(num.missing ?? []), ...(den.missing ?? [])])].join(', ')} is unknown.`,
          constraintIds: [c.id],
        });
        continue;
      }
      if (c.value < 0) {
        diagnostics.push({ severity: 'error', code: 'negative-value', message: `"${describeConstraint(c, f)}" must not be negative.`, constraintIds: [c.id] });
        continue;
      }
      if (den.vec.every((x) => x === 0)) {
        diagnostics.push({
          severity: 'error',
          code: 'empty-reference',
          message: `The reference of "${describeConstraint(c, f)}" contains no component (or no component with that quantity).`,
          constraintIds: [c.id],
        });
        continue;
      }
      if (num.vec.every((x) => x === 0)) {
        diagnostics.push({
          severity: 'error',
          code: 'empty-target',
          message: `"${describeConstraint(c, f)}" applies to nothing (no component has this quantity).`,
          constraintIds: [c.id],
        });
        continue;
      }
      if (c.scale === 'phr') {
        // A reactive mixture does not establish which precursors are the base resin.
        // Preserve explicit historical selections; do not silently change old recipes.
        if (c.den.type === 'basis' && c.den.basis === 'resin' &&
            f.resinLineIds === undefined && f.lines.some(l => l.role === 'reactive')) {
          diagnostics.push({severity:'error',code:'phr-basis-unconfirmed',
            message:'Choose and confirm the resin / rubber basis components in Advanced settings before using phr with reactive materials. The hardener must not be included by default.',
            constraintIds:[c.id]});
          continue;
        }
        if (c.numQuantity !== 'mass' || c.denQuantity !== 'mass' ||
            num.vec.some((v,j)=>v !== 0 && den.vec![j] !== 0)) {
          diagnostics.push({severity:'error',code:'phr-overlap',
            message:'phr requires a mass numerator outside its mass reference basis. Use weight percent for a component included in its own reference.',
            constraintIds:[c.id]});
          continue;
        }
      }
      if (c.scale === 'percent' && c.value >= 100) {
        // Only a problem when the numerator is contained in the denominator (fraction of a whole)
        const contained = num.vec.every((x, j) => x === 0 || den.vec![j] >= x - 1e-12);
        if (contained && c.value > 100) {
          diagnostics.push({
            severity: 'error',
            code: 'fraction-over-100',
            message: `"${describeConstraint(c, f)}" exceeds 100 % of a quantity that contains it.`,
            constraintIds: [c.id],
          });
          continue;
        }
      }
      const k = c.value * SCALE_FACTOR[c.scale];
      rows.push({ constraintId: c.id, coeffs: num.vec.map((x, j) => x - k * den.vec![j]), rhs: 0 });
    }
  }
  return { rows, diagnostics };
}

export interface SolveResult {
  status: 'solved' | 'underdetermined' | 'contradictory' | 'impossible' | 'invalid' | 'empty';
  /** Dispensed masses (g) per line, in formulation line order (present when solved/impossible). */
  masses?: number[];
  diagnostics: Diagnostic[];
  coefficients: LineCoefficients[];
  models: Record<string, ReactionModel>;
  degreesOfFreedom: { unknowns: number; independent: number; constraints: number };
}

export function solveFormulation(f: Formulation): SolveResult {
  const ctx = reactionContext(f);
  const models = ctx.models;
  const coefs = computeLineCoefficients(f, ctx);
  const diagnostics: Diagnostic[] = [];
  for (const lc of coefs) {
    for (const msg of lc.issues) diagnostics.push({ severity: 'warning', code: 'line-issue', message: msg, lineIds: [lc.lineId] });
    for (const msg of lc.notes) diagnostics.push({ severity: 'info', code: 'line-note', message: msg, lineIds: [lc.lineId] });
  }
  // A contradictory material role/fate is not merely a missing optional property.
  // Never publish a solved recipe with a reactive ingredient classified as a removed/retained medium.
  for (const line of f.lines) {
    for(const message of materialPropertyErrors(line.chemical)) diagnostics.push({
      severity:'error',code:'invalid-material-property',message:'"'+line.chemical.name+'": '+message,lineIds:[line.id],
    });
    if (line.chemical.volatile === false && (line.role === 'solvent' || line.chemical.category === 'solvent') &&
        line.processingFate === undefined) {
      diagnostics.push({severity:'error',code:'nonvolatile-medium-fate',
        message:`"${line.chemical.name}" is explicitly nonvolatile. Specify its processing fate (retained liquid or removed) in material properties; it cannot be assumed to evaporate.`,lineIds:[line.id]});
    }
    if (line.processingFate !== undefined && !['solvent', 'additive'].includes(line.role)) {
      diagnostics.push({ severity: 'error', code: 'invalid-material-fate', message: `"${line.chemical.name}" has a processing fate that requires a solvent or additive role. Correct its role or reset its fate.`, lineIds: [line.id] });
    }
  }
  const n = f.lines.length;
  if (n === 0) {
    return {
      status: 'empty',
      diagnostics: [{ severity: 'info', code: 'empty', message: 'Add components to start the formulation.' }],
      coefficients: coefs,
      models,
      degreesOfFreedom: { unknowns: 0, independent: 0, constraints: f.constraints.length },
    };
  }
  if(diagnostics.some(d=>d.code==='invalid-material-property')) return {status:'invalid',diagnostics,coefficients:coefs,models,degreesOfFreedom:{unknowns:n,independent:0,constraints:f.constraints.length}};
  const compiled = compileConstraints(f, coefs);
  diagnostics.push(...compiled.diagnostics);
  const rows = compiled.rows;
  const dof = { unknowns: n, independent: 0, constraints: f.constraints.length };
  const name = (j: number) => coefs[j].name;
  const cById = new Map(f.constraints.map((c) => [c.id, c]));
  const descr = (id: string) => describeConstraint(cById.get(id)!, f);

  const sys = analyzeLinearSystem(
    rows.map((r) => r.coeffs),
    rows.map((r) => r.rhs),
  );
  dof.independent = sys.rank;

  for (const o of sys.rows) {
    if (o.status === 'redundant') {
      const others = o.involved.filter((i) => i !== o.index).map((i) => `"${descr(rows[i].constraintId)}"`);
      diagnostics.push({
        severity: 'warning',
        code: 'redundant',
        message: `"${descr(rows[o.index].constraintId)}" is redundant: it is already implied by ${others.join(' and ') || 'the other constraints'}. Remove it or it may become contradictory when values change.`,
        constraintIds: o.involved.map((i) => rows[i].constraintId),
      });
    } else if (o.status === 'contradictory') {
      const ids = o.involved.map((i) => rows[i].constraintId);
      diagnostics.push({
        severity: 'error',
        code: 'contradictory',
        message: `Contradictory constraints: ${ids.map((id) => `"${descr(id)}"`).join(', ')} cannot all be satisfied. Remove or change one of them.`,
        constraintIds: ids,
      });
    }
  }

  const hasErrors = () => diagnostics.some((d) => d.severity === 'error');

  if (!sys.consistent) {
    return { status: 'contradictory', diagnostics, coefficients: coefs, models, degreesOfFreedom: dof };
  }
  if (sys.rank < n) {
    const undetermined = sys.undeterminedColumns.map(name);
    const missing = n - sys.rank;
    const hasScale = rows.some((r) => r.rhs !== 0);
    diagnostics.push({
      severity: hasErrors() ? 'warning' : 'info',
      code: 'underdetermined',
      message:
        `Insufficient information: ${missing} more independent constraint${missing > 1 ? 's are' : ' is'} needed. ` +
        `Not yet determined: ${undetermined.join(', ')}.` +
        (hasScale ? '' : ' No batch size is defined yet (e.g. total mass or a fixed amount of one component).'),
      lineIds: sys.undeterminedColumns.map((j) => coefs[j].lineId),
    });
    return { status: hasErrors() ? 'invalid' : 'underdetermined', diagnostics, coefficients: coefs, models, degreesOfFreedom: dof };
  }
  if (hasErrors()) {
    return { status: 'invalid', diagnostics, coefficients: coefs, models, degreesOfFreedom: dof };
  }
  const x = sys.solution!;
  if (x.some(v => !Number.isFinite(v))) {
    diagnostics.push({severity:'error', code:'nonfinite-solution', message:'The solver did not produce finite masses. Check the scale and conditioning of the constraints.'});
    return { status: 'invalid', diagnostics, coefficients: coefs, models, degreesOfFreedom: dof };
  }
  if (rows.every((r) => r.rhs === 0)) {
    diagnostics.push({
      severity: 'error',
      code: 'no-scale',
      message: 'All constraints are ratios: the only solution is an empty formulation. Add a batch size or a fixed amount.',
    });
    return { status: 'invalid', diagnostics, coefficients: coefs, models, degreesOfFreedom: dof };
  }
  const scaleRef = Math.max(...x.map(Math.abs));
  const negative = x.map((v, j) => [v, j] as const).filter(([v]) => v < -1e-9 * scaleRef);
  if (negative.length) {
    diagnostics.push({
      severity: 'error',
      code: 'negative-amount',
      message:
        `Physically impossible formulation: ${negative.map(([v, j]) => `${name(j)} would need ${v.toPrecision(4)} g`).join('; ')}. ` +
        'Typically the specified fractions add up to more than 100 % of their basis, or a ratio conflicts with a fixed amount.',
      lineIds: negative.map(([, j]) => coefs[j].lineId),
    });
    return { status: 'impossible', masses: x, diagnostics, coefficients: coefs, models, degreesOfFreedom: dof };
  }
  // A linear ratio constraint can be algebraically satisfied by 0 = k × 0.
  // A final-material percentage must have a positive final-mass denominator.
  for (const c of f.constraints) {
    if (c.type !== 'ratio') continue;
    if (c.scale === 'phr') {
      const den = selectorVector(c.den, c.denQuantity, coefs, f);
      if (den.vec && !(den.vec.reduce((sum,v,j)=>sum+v*Math.max(0,x[j]),0)>0)) {
        diagnostics.push({severity:'error',code:'zero-phr-reference',message:'phr requires a positive reference mass.',constraintIds:[c.id]});
      }
      continue;
    }
    if (c.den.type !== 'basis' || c.den.basis !== 'retained' || c.denQuantity !== 'mass') continue;
    const den = selectorVector(c.den, c.denQuantity, coefs, f);
    if (den.vec && den.vec.reduce((sum, v, j) => sum + v * Math.max(0, x[j]), 0) <= 1e-12 * scaleRef) {
      diagnostics.push({ severity: 'error', code: 'zero-retained-reference', message: `"${describeConstraint(c, f)}" needs a positive final retained mass; a zero-mass final material has no defined composition percentage.`, constraintIds: [c.id] });
    }
  }
  if (hasErrors()) return { status: 'invalid', diagnostics, coefficients: coefs, models, degreesOfFreedom: dof };
  x.forEach((v, j) => {
    if (v === 0 || Math.abs(v) <= 1e-9 * scaleRef) {
      diagnostics.push({ severity: 'warning', code: 'zero-amount', message: `${name(j)} has a zero amount.`, lineIds: [coefs[j].lineId] });
    }
  });
  // Certify the actual masses we will publish, not the pre-clamp algebraic solution.
  // For each original row use its own dimensional scale: |b| + sum |a_j x_j|.
  // A relative tolerance without a batch-sized floor prevents small-ingredient errors being hidden.
  // For ratios evaluate numerator and denominator separately, avoiding cancellation in compiled coefficients.
  const masses = x.map(v => Math.max(0, v));
  const tolerance = 1e-8;
  const dot = (v: number[]) => v.reduce((sum, a, j) => sum + a * masses[j], 0);
  const magnitude = (v: number[]) => v.reduce((sum, a, j) => sum + Math.abs(a * masses[j]), 0);
  for (const row of rows) {
    const c = cById.get(row.constraintId)!;
    let residual: number;
    let reference: number;
    if (c.type === 'ratio') {
      const numerator = selectorVector(c.num, c.numQuantity, coefs, f).vec!;
      const denominator = selectorVector(c.den, c.denQuantity, coefs, f).vec!;
      const k = c.value * SCALE_FACTOR[c.scale];
      residual = dot(numerator) - k * dot(denominator);
      reference = magnitude(numerator) + Math.abs(k) * magnitude(denominator);
    } else {
      residual = dot(row.coeffs) - row.rhs;
      reference = magnitude(row.coeffs) + Math.abs(row.rhs);
    }
    if (!Number.isFinite(residual) || !Number.isFinite(reference) || Math.abs(residual) > tolerance * reference) {
      diagnostics.push({
        severity: 'error', code: 'constraint-residual',
        message: `"${descr(row.constraintId)}" is not satisfied by the computed nonnegative masses (relative tolerance ${tolerance}). Check conflicting targets or numerical conditioning.`,
        constraintIds: [row.constraintId],
      });
    }
  }
  if (hasErrors()) return { status: 'contradictory', diagnostics, coefficients: coefs, models, degreesOfFreedom: dof };
  return { status: 'solved', masses, diagnostics, coefficients: coefs, models, degreesOfFreedom: dof };
}

export type { Constraint };
