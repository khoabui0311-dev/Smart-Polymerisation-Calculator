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
import type { Basis, Formulation, ValueConstraint } from '../engine/types';
import { describeConstraint } from '../engine/describe';

export type RescaleResult =
  | { ok: true; f: Formulation; mode: 'batch-target' | 'scaled' | 'new-batch'; factor?: number; kept: string[]; scaledCount: number; retargeted?: string[] }
  | { ok: false; reason: string };

const massOn = (f: Formulation, basis: Basis): number | undefined => {
  const r = calculate(f);
  return r.solve.status === 'solved' ? r.evaluation?.totals[basis] : undefined;
};

/** The batch size targets: a mass on a stated basis (everything weighed, reactive components, …). Each basis is a different quantity. */
export const isBatchTarget = (c: Formulation['constraints'][number]): c is ValueConstraint & { target: { type: 'basis'; basis: Basis } } =>
  !c.ownerLineId && c.type === 'value' && c.target.type === 'basis' && c.quantity === 'mass';

/** What the basis is called in messages about its mass. */
const MASS_NAME: Record<Basis, string> = { total: 'total', reactive: 'reactive-component mass', solids: 'dry solids mass', resin: 'resin / rubber mass', retained: 'final dry mass', solvent: 'solvent mass' };

/** New total mass `grams` (g). Never changes a constraint marked `fixed`. */
export const rescaleToTotal = (f: Formulation, grams: number, unit = 'g'): RescaleResult => rescaleTo(f, 'total', grams, unit);

/** New mass `grams` (g) on one basis. Never changes a constraint marked `fixed`, and never turns one basis into another. */
export function rescaleTo(f: Formulation, basis: Basis, grams: number, unit = 'g'): RescaleResult {
  if (!(grams > 0) || !Number.isFinite(grams)) return { ok: false, reason: 'Enter a batch size greater than zero.' };
  const fixed = f.constraints.filter((c) => c.type === 'value' && c.fixed);
  const kept = fixed.map((c) => describeConstraint(c, f));

  // 1. A target on this basis exists: change it; the solver keeps every entered amount.
  const batch = f.constraints.find((c) => isBatchTarget(c) && c.target.basis === basis);
  if (batch) {
    const g: Formulation = { ...f, constraints: f.constraints.map((c) => (c.id === batch.id ? { ...c, value: grams, displayUnit: unit } : c)) };
    return { ok: true, f: g, mode: 'batch-target', kept, scaledCount: 0 };
  }

  // Adding a size to entries that already exclude each other would only hide which of them is wrong.
  if (['contradictory', 'impossible'].includes(calculate(f).solve.status)) return { ok: false, reason: 'The entries do not fit together yet (see the message below the table). Resolve that first; nothing was changed.' };
  const free = f.constraints.filter((c) => c.type === 'value' && !c.fixed);
  const T1 = massOn(f, basis);
  // 2. Not yet solvable, or nothing to scale: add the batch size as a target.
  if (T1 !== undefined && !(T1 > 0)) return { ok: false, reason: `This recipe has no ${MASS_NAME[basis]} to scale.` };
  if (T1 === undefined || free.length === 0) {
    if (T1 !== undefined && free.length === 0 && fixed.length)
      return { ok: false, reason: `Every entered amount is fixed (${kept.join(', ')}). Unlock one of them, or add a target that can change, to set a new batch size.` };
    return { ok: true, f: { ...f, constraints: [...f.constraints, C.batch(basis, grams, unit)] }, mode: 'new-batch', kept, scaledCount: 0 };
  }

  const scaled = (k: number): Formulation => ({ ...f, constraints: f.constraints.map((c) => (c.type === 'value' && !c.fixed ? { ...c, value: c.value * k } : c)) });
  const T2 = massOn(scaled(2), basis);
  if (T2 === undefined) return { ok: false, reason: 'The batch size could not be changed: the formulation does not solve when its amounts are scaled.' };
  const tFree = T2 - T1;
  const tFixed = T1 - tFree;
  if (!(tFree > 1e-12)) return { ok: false, reason: `The ${MASS_NAME[basis]} is determined by fixed amounts only (${kept.join(', ')}). Unlock one of them to change the batch size.` };
  const k = (grams - tFixed) / tFree;
  if (!(k > 0))
    return {
      ok: false,
      reason: `The fixed amounts alone need ${+tFixed.toPrecision(6)} g, more than the new batch of ${+grams.toPrecision(6)} g. Unlock ${kept.length === 1 ? kept[0] : 'some of them'} or choose a larger batch.`,
    };
  const g = scaled(k);
  const check = massOn(g, basis);
  if (check === undefined || Math.abs(check - grams) > 1e-9 * Math.max(1, grams))
    return { ok: false, reason: 'The batch size could not be changed exactly; nothing was changed.' };
  const retargeted = f.constraints.filter((c) => isBatchTarget(c) && !c.fixed).map((c) => `${describeConstraint(c, f)} → ${describeConstraint(g.constraints.find((x) => x.id === c.id)!, g)}`);
  return { ok: true, f: g, mode: 'scaled', factor: k, kept, scaledCount: free.length, retargeted };
}

/** Plain-language notice for a successful rescale. */
export function rescaleNotice(r: Extract<RescaleResult, { ok: true }>, totalText: string): string {
  const keptText = r.kept.length ? ` Kept fixed: ${r.kept.join('; ')}.` : '';
  if (r.mode === 'batch-target') return `Batch size set to ${totalText}. Entered amounts were kept; calculated amounts were re-solved.${keptText}`;
  if (r.mode === 'new-batch') return `Batch size ${totalText} added as a target.`;
  const k = String(+r.factor!.toPrecision(4));
  // A target on another basis is an entry of the user too: say that it was scaled, and to what.
  const targets = r.retargeted?.length ? ` Scaled with it: ${r.retargeted.join('; ')}.` : '';
  return (r.kept.length
    ? `Batch changed to ${totalText}: ${r.scaledCount} entered amount${r.scaledCount === 1 ? '' : 's'} scaled ×${k}.${keptText} Ratios that involve a fixed amount change accordingly. Ctrl+Z undoes.`
    : `Batch scaled ×${k} to ${totalText}: every entered amount was multiplied by the same factor, so all ratios and percentages are unchanged. Ctrl+Z undoes.`) + targets;
}
