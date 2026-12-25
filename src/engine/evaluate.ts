import type { Basis, Formulation } from './types';
import { computeLineCoefficients, groupEqPerGram, reactionContext, type LineCoefficients } from './coefficients';
import type { ReactionModel } from './reactions';

/**
 * Exact quantities derived from dispensed masses. "Exact" means: pure arithmetic on the input
 * properties (no model). Used both for calculated (theoretical) and recorded (actual) amounts.
 */
export interface LineAmounts {
  lineId: string;
  name: string;
  mass: number;
  volume?: number;
  activeMass: number;
  materialMass: number;
  moles?: number;
  solidsMass: number;
  solventMass: number;
  retainedLiquidMass: number;
  removedNonvolatileMass: number;
  /** eq per reaction subsystem. */
  eq: Record<string, { A?: number; B?: number; poly?: number; cta?: number }>;
  wtPercentTotal: number;
  wtPercentSolids?: number;
  molPercentReactive?: number;
  volPercentTotal?: number;
  cost?: number;
}

export interface SideTotals {
  eqA?: number;
  eqB?: number;
  eqPoly?: number;
  eqCta?: number;
  /** eq ratio as conventionally quoted by the model (numerator side / other side). */
  ratio?: number;
  ratioName?: string;
  limiting?: 'A' | 'B' | 'balanced';
  /** r = limiting / excess eq (≤ 1). */
  r?: number;
}

export interface Evaluation {
  lines: LineAmounts[];
  coefficients: LineCoefficients[];
  models: Record<string, ReactionModel>;
  totals: Record<Basis, number> & { retainedLiquid: number; removedNonvolatile: number; volume?: number; volumeComplete: boolean; molesReactive?: number; cost?: number; costComplete: boolean };
  reactions: Record<string, SideTotals>;
  massBalance: { sumLines: number; solidsPlusSolvent: number; accountedMass: number; ok: boolean };
}

export function evaluateMasses(f: Formulation, masses: number[]): Evaluation {
  const ctx = reactionContext(f);
  const coefs = computeLineCoefficients(f, ctx);
  const total = masses.reduce((a, b) => a + b, 0);
  const lines: LineAmounts[] = coefs.map((lc, j) => {
    const m = masses[j] ?? 0;
    const eq: LineAmounts['eq'] = {};
    for (const [rid, rc] of Object.entries(lc.rx)) {
      eq[rid] = {
        A: rc.eqA === undefined ? undefined : rc.eqA * m,
        B: rc.eqB === undefined ? undefined : rc.eqB * m,
        poly: rc.eqPoly === undefined ? undefined : rc.eqPoly * m,
        cta: rc.eqCta === undefined ? undefined : rc.eqCta * m,
      };
    }
    const chem = f.lines[j].chemical;
    return {
      lineId: lc.lineId,
      name: lc.name,
      mass: m,
      volume: lc.mLPerGram !== undefined ? lc.mLPerGram * m : undefined,
      activeMass: lc.activeFraction * m,
      materialMass: lc.materialFraction * m,
      moles: lc.molPerGram !== undefined ? lc.molPerGram * m : undefined,
      solidsMass: lc.basis.solids * m,
      solventMass: lc.basis.solvent * m,
      retainedLiquidMass: lc.retainedLiquidFraction * m,
      removedNonvolatileMass: lc.removedNonvolatileFraction * m,
      eq,
      wtPercentTotal: total > 0 ? (100 * m) / total : 0,
      cost: chem.costPerKg !== undefined ? (chem.costPerKg * lc.materialFraction * m) / 1000 : undefined,
    };
  });

  const sumBasis = (b: Basis) => coefs.reduce((a, lc, j) => a + lc.basis[b] * masses[j], 0);
  const volumes = lines.map((l) => l.volume);
  const volumeComplete = volumes.every((v) => v !== undefined);
  const volume = volumeComplete ? volumes.reduce<number>((a, v) => a + (v ?? 0), 0) : undefined;
  const costs = lines.map((l) => l.cost);
  const costComplete = costs.every((c) => c !== undefined);
  const solids = sumBasis('solids');
  const reactiveMoles = lines.filter((_, j) => coefs[j].isReactive).map((l) => l.moles);
  const molesReactive = reactiveMoles.every((x) => x !== undefined) ? reactiveMoles.reduce<number>((a, b) => a + (b ?? 0), 0) : undefined;
  lines.forEach((l, j) => {
    if (solids > 0) l.wtPercentSolids = (100 * l.solidsMass) / solids;
    if (volume) l.volPercentTotal = l.volume !== undefined ? (100 * l.volume) / volume : undefined;
    if (coefs[j].isReactive && molesReactive && l.moles !== undefined) l.molPercentReactive = (100 * l.moles) / molesReactive;
  });

  const reactions: Record<string, SideTotals> = {};
  for (const r of f.reactions) {
    const model = ctx.models[r.id];
    const acc = (k: 'A' | 'B' | 'poly' | 'cta') => {
      let s = 0;
      for (const l of lines) {
        const e = l.eq[r.id];
        if (!e) continue;
        if (e[k] === undefined) return undefined;
        s += e[k]!;
      }
      return s;
    };
    const t: SideTotals = { eqA: acc('A'), eqB: acc('B'), eqPoly: acc('poly'), eqCta: acc('cta') };
    if (model.mechanism === 'step' && t.eqA !== undefined && t.eqB !== undefined && t.eqA > 0 && t.eqB > 0) {
      const num = model.ratioNumerator === 'A' ? t.eqA : t.eqB;
      const den = model.ratioNumerator === 'A' ? t.eqB : t.eqA;
      t.ratio = num / den;
      t.ratioName = model.ratioName;
      const rel = Math.abs(t.eqA - t.eqB) / Math.max(t.eqA, t.eqB);
      t.limiting = rel < 1e-9 ? 'balanced' : t.eqA < t.eqB ? 'A' : 'B';
      t.r = Math.min(t.eqA, t.eqB) / Math.max(t.eqA, t.eqB);
    }
    reactions[r.id] = t;
  }

  const solvent = sumBasis('solvent');
  const retainedRaw = sumBasis('retained');
  const retainedLiquid = lines.reduce((a,l)=>a+l.retainedLiquidMass,0);
  const removedNonvolatile = lines.reduce((a,l)=>a+l.removedNonvolatileMass,0);
  return {
    lines,
    coefficients: coefs,
    models: ctx.models,
    totals: {
      total,
      reactive: sumBasis('reactive'),
      solids,
      resin: sumBasis('resin'),
      solvent,
      retained: retainedRaw,
      retainedLiquid,
      removedNonvolatile,
      volume,
      volumeComplete,
      molesReactive,
      cost: costComplete ? costs.reduce<number>((a, c) => a + (c ?? 0), 0) : undefined,
      costComplete,
    },
    reactions,
    massBalance: {
      sumLines: total,
      solidsPlusSolvent: solids + solvent,
      accountedMass: solids + solvent + retainedLiquid + removedNonvolatile,
      ok: Math.abs(solids + solvent + retainedLiquid + removedNonvolatile - total) <= 1e-9 * Math.max(1, total),
    },
  };
}

/** Group inventory (1 eq per group) of a functional group across all lines, in mol. */
export function groupInventory(f: Formulation, ev: Evaluation, group: string): number | undefined {
  let s = 0;
  for (let j = 0; j < f.lines.length; j++) {
    const g = groupEqPerGram(f.lines[j], ev.coefficients[j], group);
    if (!f.lines[j].chemical.groups.some((x) => x.group === group)) continue;
    if (g.eq === undefined) return undefined;
    s += g.eq * ev.lines[j].mass;
  }
  return s;
}
