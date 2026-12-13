import type { Basis, Constraint, Formulation, Quantity } from '../engine/types';
import { C, toBase, fromBase, dimensionOf } from '../engine';

export type SpecKind = 'free' | 'amount' | 'wt' | 'phr' | 'molratio' | 'molpct' | 'molrel' | 'eqpct' | 'loading' | 'volpct' | 'conc' | 'custom';

export const SPEC_OPTIONS: { kind: SpecKind; label: string; help: string }[] = [
  { kind: 'free', label: 'Determined by other constraints', help: 'The solver calculates this amount.' },
  { kind: 'amount', label: 'Fixed amount (lock)', help: 'Mass, volume, moles or equivalents of this component.' },
  { kind: 'wt', label: 'Weight % of a basis', help: 'If the component belongs to the basis it is "of" (included), otherwise "relative to" (excluded).' },
  { kind: 'phr', label: 'phr (parts per hundred resin/rubber)', help: 'g per 100 g of the resin/rubber basis (Settings of the formulation define which components).' },
  { kind: 'molratio', label: 'Molar ratio to another component', help: 'n(this) : n(other) = a : b, e.g. dithiol : trithiol = 6 : 1.' },
  { kind: 'molpct', label: 'mol % within selected components (substitution)', help: 'e.g. 80 mol% of the diacrylates is PEGDA.' },
  { kind: 'molrel', label: 'mol % relative to other component(s)', help: 'e.g. catalyst 5 mol% relative to the diamine.' },
  { kind: 'eqpct', label: 'Equivalent % of a reacting population', help: 'Share of the reactive sites of one side contributed by this component.' },
  { kind: 'loading', label: 'Loading per functional group (mol %)', help: 'mol of this component per 100 mol of groups: a reaction side or any functional group (e.g. ester groups).' },
  { kind: 'volpct', label: 'Volume % of total', help: 'Requires densities; assumes additive volumes.' },
  { kind: 'conc', label: 'Concentration in total volume (mol/L)', help: 'e.g. [M]₀ = 2 mol/L. Requires densities; additive volumes.' },
];

export interface SpecParams {
  value?: number;
  unit?: string;
  basis?: Basis;
  refLineId?: string;
  a?: number;
  b?: number;
  setLineIds?: string[];
  reactionId?: string;
  side?: 'A' | 'B' | 'AB';
  refGroup?: string; // for loading: group id, or '' for reaction side
}

export function detectSpec(f: Formulation, lineId: string): { kind: SpecKind; c?: Constraint; params: SpecParams } {
  const c = f.constraints.find((x) => x.ownerLineId === lineId);
  if (!c) return { kind: 'free', params: {} };
  if (c.type === 'value') {
    if (c.target.type === 'line' && c.quantity !== 'activeMass' && c.quantity !== 'solidsMass' && c.quantity !== 'retainedMass') {
      const unit = c.displayUnit ?? defaultUnit(c.quantity);
      return { kind: 'amount', c, params: { value: +fromBase(c.value, unit).toPrecision(12), unit } };
    }
    return { kind: 'custom', c, params: {} };
  }
  const own = c.num.type === 'line' && c.num.lineId === lineId;
  if (!own) return { kind: 'custom', c, params: {} };
  if (c.scale === 'phr') return { kind: 'phr', c, params: { value: c.value } };
  if (c.scale === 'per_L') return { kind: 'conc', c, params: { value: c.value } };
  if (c.numQuantity === 'mass' && c.denQuantity === 'mass' && c.den.type === 'basis' && c.scale === 'percent') return { kind: 'wt', c, params: { value: c.value, basis: c.den.basis } };
  if (c.numQuantity === 'volume' && c.denQuantity === 'volume' && c.den.type === 'basis' && c.den.basis === 'total') return { kind: 'volpct', c, params: { value: c.value } };
  if (c.numQuantity === 'moles' && c.denQuantity === 'moles' && c.den.type === 'line' && c.pair) return { kind: 'molratio', c, params: { a: c.pair[0], b: c.pair[1], refLineId: c.den.lineId } };
  if (c.numQuantity === 'moles' && c.denQuantity === 'moles' && c.den.type === 'lines' && c.scale === 'percent') {
    return c.den.lineIds.includes(lineId) ? { kind: 'molpct', c, params: { value: c.value, setLineIds: c.den.lineIds } } : { kind: 'molrel', c, params: { value: c.value, setLineIds: c.den.lineIds } };
  }
  if (c.numQuantity === 'eq' && c.denQuantity === 'eq' && c.den.type === 'side') return { kind: 'eqpct', c, params: { value: c.value, reactionId: c.den.reactionId, side: c.den.side } };
  if (c.numQuantity === 'moles' && c.denQuantity === 'eq' && (c.den.type === 'side' || c.den.type === 'group'))
    return {
      kind: 'loading',
      c,
      params: c.den.type === 'side' ? { value: c.value, reactionId: c.den.reactionId, side: c.den.side, refGroup: '' } : { value: c.value, refGroup: c.den.group },
    };
  return { kind: 'custom', c, params: {} };
}

export function defaultUnit(q: Quantity): string {
  return q === 'volume' ? 'mL' : q === 'moles' ? 'mmol' : q === 'eq' ? 'meq' : 'g';
}

const QTY_FOR_DIM: Record<string, Quantity> = { mass: 'mass', volume: 'volume', amount: 'moles', equivalents: 'eq' };

/** Build a constraint for a line from friendly parameters, or an error message. */
export function buildSpec(kind: SpecKind, lineId: string, p: SpecParams): { c?: Constraint; error?: string } {
  const need = (v: number | undefined, name = 'value') => (v === undefined || !Number.isFinite(v) ? `Enter a ${name}.` : undefined);
  const extra = { ownerLineId: lineId };
  switch (kind) {
    case 'free':
      return {};
    case 'amount': {
      const e = need(p.value);
      if (e) return { error: e };
      const unit = p.unit ?? 'g';
      const dim = dimensionOf(unit)!;
      return { c: C.value(C.line(lineId), QTY_FOR_DIM[dim], toBase(p.value!, unit), { ...extra, displayUnit: unit }) };
    }
    case 'wt':
      return need(p.value) ? { error: need(p.value) } : { c: C.ratio(C.line(lineId), 'mass', C.basis(p.basis ?? 'total'), 'mass', p.value!, 'percent', extra) };
    case 'phr':
      return need(p.value) ? { error: need(p.value) } : { c: C.phr(lineId, p.value!) };
    case 'molratio':
      if (!p.refLineId) return { error: 'Choose the reference component.' };
      if (!(p.a! > 0) || !(p.b! > 0)) return { error: 'Enter both numbers of the ratio (> 0).' };
      return { c: C.molarRatio(lineId, p.refLineId, p.a!, p.b!) };
    case 'molpct': {
      const set = [...new Set([lineId, ...(p.setLineIds ?? [])])];
      if (set.length < 2) return { error: 'Select at least one other component in the group.' };
      return need(p.value) ? { error: need(p.value) } : { c: C.ratio(C.line(lineId), 'moles', C.lines(set), 'moles', p.value!, 'percent', extra) };
    }
    case 'molrel': {
      const set = (p.setLineIds ?? []).filter((x) => x !== lineId);
      if (!set.length) return { error: 'Select the reference component(s).' };
      return need(p.value) ? { error: need(p.value) } : { c: C.ratio(C.line(lineId), 'moles', C.lines(set), 'moles', p.value!, 'percent', extra) };
    }
    case 'eqpct':
      if (!p.reactionId) return { error: 'Choose the reaction.' };
      return need(p.value) ? { error: need(p.value) } : { c: C.ratio(C.line(lineId), 'eq', C.side(p.reactionId, p.side ?? 'B'), 'eq', p.value!, 'percent', extra) };
    case 'loading': {
      const e = need(p.value);
      if (e) return { error: e };
      if (p.refGroup) return { c: C.ratio(C.line(lineId), 'moles', C.group(p.refGroup), 'eq', p.value!, 'percent', extra) };
      if (!p.reactionId) return { error: 'Choose the reaction side or a functional group.' };
      return { c: C.ratio(C.line(lineId), 'moles', C.side(p.reactionId, p.side ?? 'A'), 'eq', p.value!, 'percent', extra) };
    }
    case 'volpct':
      return need(p.value) ? { error: need(p.value) } : { c: C.ratio(C.line(lineId), 'volume', C.basis('total'), 'volume', p.value!, 'percent', extra) };
    case 'conc':
      return need(p.value) ? { error: need(p.value) } : { c: C.ratio(C.line(lineId), 'moles', C.basis('total'), 'volume', p.value!, 'per_L', extra) };
    case 'custom':
      return { error: 'Use the advanced constraint editor.' };
  }
}

export const BASIS_OPTIONS: { id: Basis; label: string }[] = [
  { id: 'total', label: 'Total formulation' },
  { id: 'reactive', label: 'Reactive components' },
  { id: 'solids', label: 'Dry solids (non-volatile)' },
  { id: 'resin', label: 'Resin / rubber (phr basis)' },
  { id: 'retained', label: 'Theoretical retained dry mass' },
  { id: 'solvent', label: 'Solvent / volatiles' },
];
