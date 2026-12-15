import type { Basis, Constraint, Formulation, Quantity, Selector } from './types';
import { fromBase, formatSig } from './units';
import { getReactionModel } from './reactions';
import { groupSymbol } from './groups';

const BASIS_SHORT: Record<Basis, string> = {
  total: 'total formulation',
  reactive: 'reactive components',
  solids: 'solids',
  resin: 'resin',
  solvent: 'solvent',
  retained: 'retained dry mass',
};

const QTY_NOUN: Record<Quantity, string> = {
  mass: 'mass',
  volume: 'volume',
  activeMass: 'active mass',
  moles: 'moles',
  eq: 'equivalents',
  solidsMass: 'solids mass',
  retainedMass: 'retained dry mass',
};

export function selectorLabel(sel: Selector, f: Formulation): string {
  const nameOf = (id: string) => {
    const l = f.lines.find((x) => x.id === id);
    return l ? l.chemical.abbreviation || l.chemical.name : '(removed component)';
  };
  switch (sel.type) {
    case 'line':
      return nameOf(sel.lineId);
    case 'lines':
      return sel.lineIds.length === 1 ? nameOf(sel.lineIds[0]) : `{${sel.lineIds.map(nameOf).join(' + ')}}`;
    case 'basis':
      return f.lines.some(l=>l.processingFate==='retained_liquid') && sel.basis==='retained' ? 'final retained material (including gel medium)' : f.lines.some(l=>l.processingFate==='retained_liquid') && sel.basis==='solids' ? 'matrix precursors (excluding designated liquid)' : BASIS_SHORT[sel.basis];
    case 'side': {
      const r = f.reactions.find((x) => x.id === sel.reactionId);
      const m = r ? getReactionModel(r.config) : undefined;
      const suffix = f.reactions.length > 1 && r ? ` (${r.name})` : '';
      if (sel.side === 'A') return `${m?.sideA?.label ?? (m?.polymerizable ? 'monomer C=C' : 'A')} groups${suffix}`;
      if (sel.side === 'B') return `${m?.sideB?.label ?? (m?.mechanism === 'living' ? 'initiating/control' : 'B')} sites${suffix}`;
      return `all reactive groups${suffix}`;
    }
    case 'reaction': {
      const r = f.reactions.find((x) => x.id === sel.reactionId);
      return r ? `subsystem "${r.name}"` : '(removed subsystem)';
    }
    case 'group':
      return `${groupSymbol(sel.group)} groups${sel.lineIds ? ' of ' + sel.lineIds.map(nameOf).join(' + ') : ''}`;
  }
}

const unitForQty: Record<Quantity, string> = { mass: 'g', volume: 'mL', activeMass: 'g', moles: 'mol', eq: 'eq', solidsMass: 'g', retainedMass: 'g' };

function selectorContains(outer: Selector, inner: Selector, f: Formulation): boolean {
  if (inner.type === 'line' && outer.type === 'lines') return outer.lineIds.includes(inner.lineId);
  if (inner.type === 'line' && outer.type === 'reaction') {
    const line = f.lines.find((l) => l.id === inner.lineId);
    return !!line && (line.reactionIds ?? [f.reactions[0]?.id]).includes(outer.reactionId) && (line.role === 'reactive' || line.role === 'control_agent');
  }
  if (inner.type === 'line' && outer.type === 'basis') {
    const line = f.lines.find((l) => l.id === inner.lineId);
    if (!line) return false;
    if (outer.basis === 'total') return true;
    if (outer.basis === 'reactive') return line.role === 'reactive';
    if (outer.basis === 'resin') return f.resinLineIds ? f.resinLineIds.includes(line.id) : line.role === 'reactive' || line.role === 'polymer';
    if (outer.basis === 'solvent') return line.processingFate!=='retained_liquid' && (line.chemical.volatile ?? (line.role==='solvent'||line.chemical.category==='solvent'));
    if (outer.basis === 'retained' && line.processingFate==='retained_liquid') return true;
    if (outer.basis === 'solids' || outer.basis === 'retained') return line.processingFate===undefined && line.role !== 'solvent';
  }
  return false;
}

export function describeConstraint(c: Constraint, f: Formulation): string {
  if (c.label) return c.label;
  if (c.type === 'value') {
    const unit = c.displayUnit ?? unitForQty[c.quantity];
    let v: string;
    try {
      v = `${formatSig(fromBase(c.value, unit), 5)} ${unit}`;
    } catch {
      v = `${formatSig(c.value, 5)} ${unitForQty[c.quantity]}`;
    }
    const tgt = selectorLabel(c.target, f);
    if (c.target.type === 'basis') return `${QTY_NOUN[c.quantity]} of ${tgt} = ${v}`;
    return `${tgt}: ${QTY_NOUN[c.quantity]} = ${v}`;
  }
  const num = selectorLabel(c.num, f);
  const den = selectorLabel(c.den, f);
  const val = formatSig(c.value, 5);
  // Stoichiometric ratio between sides
  if (c.num.type === 'side' && c.den.type === 'side' && c.numQuantity === 'eq' && c.denQuantity === 'eq') {
    return `${num.replace(/ (groups|sites)/, '')} : ${den.replace(/ (groups|sites)/, '')} = ${val}`;
  }
  if (c.scale === 'per_L') return `[${num}] = ${val} mol/L (${QTY_NOUN[c.numQuantity]} per volume of ${den})`;
  if (c.pair) return `${num} : ${den} = ${formatSig(c.pair[0], 5)} : ${formatSig(c.pair[1], 5)} (${c.numQuantity === 'moles' ? 'molecular molar' : c.numQuantity === 'eq' ? (c.num.type === 'group' && c.den.type === 'group' ? 'functional-group molar' : 'equivalent') : c.numQuantity === 'mass' ? 'mass' : c.numQuantity} ratio)`;
  if (c.scale === 'phr') {
    const basis = c.den.type === 'basis' && c.den.basis === 'resin'
      ? f.resinLineIds === undefined && f.lines.some(l=>l.role==='reactive') ? 'unconfirmed resin basis'
        : f.lines.filter(l=>f.resinLineIds ? f.resinLineIds.includes(l.id) : l.role==='polymer').map(l=>l.chemical.abbreviation||l.chemical.name).join(' + ') || 'empty resin basis'
      : den;
    return `${num}: ${val} phr (per 100 g ${basis})`;
  }
  if(c.scale==='percent' && c.numQuantity==='retainedMass' && c.den.type==='basis' && c.den.basis==='retained' && c.denQuantity==='mass') return `${num}: ${val} wt% of final retained material (retained fraction)`;
  const sameQ = c.numQuantity === c.denQuantity;
  if (c.scale === 'percent') {
    const pctNoun = sameQ
      ? { mass: 'wt%', volume: 'vol%', moles: 'mol%', eq: 'eq%', activeMass: 'wt% (active)', solidsMass: 'wt% (solids)', retainedMass: 'wt% (retained dry)' }[c.numQuantity]
      : `${QTY_NOUN[c.numQuantity]} % of ${QTY_NOUN[c.denQuantity]}`;
    const contained = selectorContains(c.den, c.num, f);
    return contained ? `${num}: ${val} ${pctNoun} of ${den}` : `${num}: ${val} ${pctNoun} relative to ${den}`;
  }
  if (sameQ && c.num.type === 'basis' && c.den.type === 'basis') return `${num} / ${den} (${QTY_NOUN[c.numQuantity]}) = ${val}`;
  return `${num} : ${den} = ${val} (${QTY_NOUN[c.numQuantity]}${sameQ ? '' : ' / ' + QTY_NOUN[c.denQuantity]})`;
}

export { selectorContains };
