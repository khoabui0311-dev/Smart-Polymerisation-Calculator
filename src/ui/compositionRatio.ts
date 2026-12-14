import type { Formulation, Constraint, RatioConstraint, Selector } from '../engine/types';
import { C } from '../engine';
import { computeLineCoefficients } from '../engine/coefficients';
import { selectorVector } from '../engine/solver';

export type RatioBasis = 'molecular' | 'group' | 'mass';
export interface CompositionRatio {
  basis: RatioBasis;
  left: string[];
  right: string[];
  leftGroup: string;
  rightGroup: string;
  a: number;
  b: number;
}

const ids = (s: Selector): string[] | undefined =>
  s.type === 'line' ? [s.lineId] : s.type === 'lines' ? s.lineIds : s.type === 'group' ? s.lineIds : undefined;

/** Recognize only ratios that this editor can round-trip without changing their meaning. */
export function readCompositionRatio(c: Constraint): CompositionRatio | undefined {
  if (c.type !== 'ratio' || c.ownerLineId || c.scale !== 'ratio' || c.numQuantity !== c.denQuantity || c.label) return;
  const left = ids(c.num), right = ids(c.den);
  if (!left?.length || !right?.length) return;
  const basis = c.num.type === 'group' && c.den.type === 'group' && c.numQuantity === 'eq' ? 'group'
    : c.num.type !== 'group' && c.den.type !== 'group' && c.numQuantity === 'moles' ? 'molecular'
    : c.num.type !== 'group' && c.den.type !== 'group' && c.numQuantity === 'mass' ? 'mass' : undefined;
  if (!basis) return;
  const pair = c.pair && c.pair[1] > 0 && Math.abs(c.pair[0] / c.pair[1] - c.value) <= 1e-12 * Math.max(1, Math.abs(c.value)) ? c.pair : [c.value, 1];
  return { basis, left, right, leftGroup: c.num.type === 'group' ? c.num.group : '', rightGroup: c.den.type === 'group' ? c.den.group : '', a: pair[0], b: pair[1] };
}

export function buildCompositionRatio(f: Formulation, p: CompositionRatio, initial?: Constraint): { constraint?: RatioConstraint; error?: string } {
  const validIds = new Set(f.lines.map(l => l.id));
  if (!p.left.length || !p.right.length || [...p.left, ...p.right].some(id => !validIds.has(id))) return { error: 'Select materials on both sides.' };
  if (new Set(p.left).size !== p.left.length || new Set(p.right).size !== p.right.length) return { error: 'Choose each material only once on each side.' };
  if (p.left.some(id => p.right.includes(id)) && (p.basis !== 'group' || p.leftGroup === p.rightGroup)) return { error: 'Choose non-overlapping material sets, or different functional groups.' };
  if (![p.a, p.b, p.a/p.b].every(v => Number.isFinite(v) && v > 0)) return { error: 'Enter two positive finite ratio values.' };
  if (p.basis === 'group') {
    for (const [set, group] of [[p.left, p.leftGroup], [p.right, p.rightGroup]] as const) {
      if (!group || set.some(id => !f.lines.find(l => l.id === id)?.chemical.groups.some(g => g.group === group))) return { error: 'Select a functional group present in every material on its side.' };
    }
  }
  const sel = (set: string[], group: string) => p.basis === 'group' ? C.group(group, set) : set.length === 1 ? C.line(set[0]) : C.lines(set);
  const q = p.basis === 'group' ? 'eq' : p.basis === 'molecular' ? 'moles' : 'mass';
  const num = sel(p.left, p.leftGroup), den = sel(p.right, p.rightGroup);
  const coefs = computeLineCoefficients(f);
  for (const [s, set] of [[num,p.left],[den,p.right]] as const) {
    const v = selectorVector(s, q, coefs, f);
    if (v.missing?.length) return { error: 'Missing data: ' + v.missing.join('; ') };
    if (!v.vec || set.some(id => { const x = v.vec![f.lines.findIndex(l=>l.id===id)]; return !Number.isFinite(x) || x <= 0; })) return { error: 'Selected materials need positive known content on this ratio basis.' };
  }
  return { constraint: C.ratio(num,q,den,q,p.a/p.b,'ratio',{ ...(initial ? {id: initial.id} : {}), pair:[p.a,p.b] }) };
}
