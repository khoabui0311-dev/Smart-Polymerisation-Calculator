/**
 * Changing the batch size.
 *
 * Two different operations are kept apart:
 *  - proportional scaling: every entered amount is multiplied by the same factor, so all ratios and
 *    percentages stay as they are;
 *  - solving under fixed amounts: amounts the user locked ("fixed") are kept exactly, and only the
 *    other entered amounts are scaled so that the total matches.
 *
 * The total is linear in the entered amounts (the solver is linear), so the factor for the free
 * amounts follows from two evaluations: T(k) = T_fixed + k·T_free.
 */
import { calculate } from '../engine';
import { C } from '../engine';
import type { Formulation } from '../engine/types';
import { describeConstraint } from '../engine/describe';

export type RescaleResult =
  | { ok: true; f: Formulation; mode: 'batch-target' | 'scaled' | 'new-batch'; factor?: number; kept: string[]; scaledCount: number }
  | { ok: false; reason: string };

const totalOf = (f: Formulation): number | undefined => {
  const r = calculate(f);
  return r.solve.status === 'solved' ? r.evaluation?.totals.total : undefined;
};

const isTotalBatch = (c: Formulation['constraints'][number]) =>
  !c.ownerLineId && c.type === 'value' && c.target.type === 'basis' && c.target.basis === 'total' && c.quantity === 'mass';

/** New total mass `grams` (g). Never changes a constraint marked `fixed`. */
export function rescaleToTotal(f: Formulation, grams: number, unit = 'g'): RescaleResult {
  if (!(grams > 0) || !Number.isFinite(grams)) return { ok: false, reason: 'Enter a batch size greater than zero.' };
  const fixed = f.constraints.filter((c) => c.type === 'value' && c.fixed);
  const kept = fixed.map((c) => describeConstraint(c, f));

  // 1. A total-batch target exists: change it; the solver keeps every entered amount.
  const batch = f.constraints.find(isTotalBatch);
  if (batch) {
    const g: Formulation = { ...f, constraints: f.constraints.map((c) => (c.id === batch.id ? { ...c, value: grams, displayUnit: unit } : c)) };
    return { ok: true, f: g, mode: 'batch-target', kept, scaledCount: 0 };
  }

  const free = f.constraints.filter((c) => c.type === 'value' && !c.fixed);
  const T1 = totalOf(f);
  // 2. Not yet solvable, or nothing to scale: add the batch size as a target.
  if (T1 === undefined || free.length === 0) {
    if (T1 !== undefined && free.length === 0 && fixed.length)
      return { ok: false, reason: `Every entered amount is fixed (${kept.join(', ')}). Unlock one of them, or add a target that can change, to set a new batch size.` };
    return { ok: true, f: { ...f, constraints: [...f.constraints, C.batch('total', grams, unit)] }, mode: 'new-batch', kept, scaledCount: 0 };
  }

  const scaled = (k: number): Formulation => ({ ...f, constraints: f.constraints.map((c) => (c.type === 'value' && !c.fixed ? { ...c, value: c.value * k } : c)) });
  const T2 = totalOf(scaled(2));
  if (T2 === undefined) return { ok: false, reason: 'The batch size could not be changed: the formulation does not solve when its amounts are scaled.' };
  const tFree = T2 - T1;
  const tFixed = T1 - tFree;
  if (!(tFree > 1e-12)) return { ok: false, reason: `The total is determined by fixed amounts only (${kept.join(', ')}). Unlock one of them to change the batch size.` };
  const k = (grams - tFixed) / tFree;
  if (!(k > 0))
    return {
      ok: false,
      reason: `The fixed amounts alone need ${+tFixed.toPrecision(6)} g, more than the new batch of ${+grams.toPrecision(6)} g. Unlock ${kept.length === 1 ? kept[0] : 'some of them'} or choose a larger batch.`,
    };
  const g = scaled(k);
  const check = totalOf(g);
  if (check === undefined || Math.abs(check - grams) > 1e-9 * Math.max(1, grams))
    return { ok: false, reason: 'The batch size could not be changed exactly; nothing was changed.' };
  return { ok: true, f: g, mode: 'scaled', factor: k, kept, scaledCount: free.length };
}

/** Plain-language notice for a successful rescale. */
export function rescaleNotice(r: Extract<RescaleResult, { ok: true }>, totalText: string): string {
  const keptText = r.kept.length ? ` Kept fixed: ${r.kept.join('; ')}.` : '';
  if (r.mode === 'batch-target') return `Batch size set to ${totalText}. Entered amounts were kept; calculated amounts were re-solved.${keptText}`;
  if (r.mode === 'new-batch') return `Batch size ${totalText} added as a target.`;
  const k = String(+r.factor!.toPrecision(4));
  return r.kept.length
    ? `Batch changed to ${totalText}: ${r.scaledCount} entered amount${r.scaledCount === 1 ? '' : 's'} scaled ×${k}.${keptText} Ratios that involve a fixed amount change accordingly. Ctrl+Z undoes.`
    : `Batch scaled ×${k} to ${totalText}: every entered amount was multiplied by the same factor, so all ratios and percentages are unchanged. Ctrl+Z undoes.`;
}
