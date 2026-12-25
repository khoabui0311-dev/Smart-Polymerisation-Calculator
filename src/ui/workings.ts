/**
 * How each result follows from the recipe, written out with this recipe's numbers ("58.75 / 12.25 g").
 * `check` repeats that arithmetic, so that a test can compare it with the engine's value; nothing here is used as a result.
 */
import type { Formulation } from '../engine/types';
import { formatSig, getReactionModel, type CalculationResult } from '../engine';

export interface Working {
  text: string;
  check?: number;
}
export type Workings = Map<string, Working>;

const n = (v: number) => formatSig(v, 5);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
/** "a + b + c", or the number of terms when there are too many to read. */
const terms = (xs: string[]) => (xs.length <= 3 ? xs.join(' + ') : `${xs.slice(0, 2).join(' + ')} + ${xs.length - 2} more`);
const names = (xs: string[]) => (xs.length <= 3 ? xs.join(' + ') : `${xs.length} materials`);

/** Workings of one reaction, by result key. */
export function reactionWorkings(f: Formulation, res: CalculationResult, reactionId: string): Workings {
  const out: Workings = new Map();
  const ra = res.reactions?.find((x) => x.reactionId === reactionId);
  const r = f.reactions.find((x) => x.id === reactionId);
  const ev = res.evaluation;
  if (!ra || !r || !ev) return out;
  const m = getReactionModel(r.config);
  const items = ra.sections.flatMap((s) => s.items);
  const value = (key: string) => items.find((x) => x.key === key)?.value;
  const set = (key: string, text: string, check?: number) => void out.set(key, { text, check });
  const short = (i: number) => f.lines[i].chemical.abbreviation || f.lines[i].chemical.name;
  const on = (side: 'A' | 'B' | 'poly') =>
    ev.lines.flatMap((l, i) => {
      const eq = l.eq[reactionId]?.[side] ?? 0;
      return eq > 0 ? [{ name: short(i), eq: eq * 1000, mol: l.moles === undefined ? undefined : l.moles * 1000, id: l.lineId, mass: l.activeMass }] : [];
    });
  const share = (side: ReturnType<typeof on>) =>
    terms(side.map((s) => (s.mol ? `${s.name} ${n(s.mol)} mmol × ${formatSig(s.eq / s.mol, 4)}` : `${s.name} ${n(s.eq)} meq`)));

  if (m.mechanism === 'step') {
    const A = on('A');
    const B = on('B');
    const eqA = sum(A.map((s) => s.eq));
    const eqB = sum(B.map((s) => s.eq));
    const both = new Map([...A, ...B].map((s) => [s.id, s]));
    const mass = sum([...both.values()].map((s) => s.mass));
    if (A.length) set('eqA', share(A), eqA);
    if (B.length) set('eqB', share(B), eqB);
    if (mass > 0) {
      set('concA', `${n(eqA)} / ${n(mass)} g`, eqA / mass);
      set('concB', `${n(eqB)} / ${n(mass)} g`, eqB / mass);
    }
    if (!(eqA > 0) || !(eqB > 0)) return out;
    const [num, den] = m.ratioNumerator === 'A' ? [eqA, eqB] : [eqB, eqA];
    const lim = Math.min(eqA, eqB);
    const ex = Math.max(eqA, eqB);
    const limIsA = eqA <= eqB;
    set('ratio', `${n(num)} / ${n(den)}`, num / den);
    set('r', `${n(lim)} / ${n(ex)}`, lim / ex);
    set('excess', `(${n(ex)} − ${n(lim)}) / ${n(mass)} g`, (ex - lim) / mass);
    const known = [...both.values()].every((s) => s.mol !== undefined && s.mol > 0);
    const N0 = sum([...both.values()].map((s) => s.mol ?? 0));
    const branching = (side: typeof A) => sum(side.map((s) => s.eq * (s.eq / s.mol! - 1))) / sum(side.map((s) => s.eq));
    if (known) {
      for (const [k, side] of [['A', A], ['B', B]] as const) {
        const eq = sum(side.map((s) => s.eq));
        const mol = sum(side.map((s) => s.mol!));
        const w = sum(side.map((s) => (s.eq * s.eq) / s.mol!));
        set(`fn${k}`, `Σnf / Σn = ${n(eq)} / ${n(mol)}`, eq / mol);
        set(`fw${k}`, `Σnf² / Σnf = ${n(w)} / ${n(eq)}`, w / eq);
        set(`B${k}`, `Σnf(f − 1) / Σnf = ${n(w - eq)} / ${n(eq)}`, (w - eq) / eq);
      }
      set('fnAll', `(${n(eqA)} + ${n(eqB)}) / ${n(N0)} mmol`, (eqA + eqB) / N0);
      const f3 = new Map<string, number>();
      for (const s of [...A, ...B]) f3.set(s.id, (f3.get(s.id) ?? 0) + s.eq / s.mol!);
      const xl = [...both.values()].filter((s) => f3.get(s.id)! >= 3 - 1e-9);
      set('xlConc', xl.length ? `${terms(xl.map((s) => `${s.name} ${n(s.mol!)}`))} mmol / ${n(mass)} g` : 'no material with f ≥ 3', sum(xl.map((s) => s.mol!)) / mass);
      const BA = branching(A);
      const BB = branching(B);
      const rr = lim / ex;
      const pc = 1 / Math.sqrt(rr * BA * BB);
      set(limIsA ? 'pAc' : 'pBc', `1 / √(${formatSig(rr, 4)} × ${formatSig(BA, 4)} × ${formatSig(BB, 4)})`, pc);
      set(limIsA ? 'pBc' : 'pAc', `${formatSig(rr, 4)} × ${formatSig(pc, 4)}`, rr * pc);
      const fav = (2 * lim) / N0;
      set('carGel', `2 / f_av, with f_av = 2 × ${n(lim)} / ${n(N0)} = ${n(fav)}`, 2 / fav);
    }
    for (const tag of ['p_', 'full_']) {
      const pA = value(`${tag}pA`);
      const pB = value(`${tag}pB`);
      if (pA === undefined || pB === undefined) continue;
      const from = (p: number, q: number, a: number, b: number) => ({ text: `${n(a)} × ${formatSig(q, 4)} / ${n(b)}`, check: (a * q) / b, p });
      const givenA = tag === 'full_' ? limIsA : (r.conversionOf ?? 'limiting') === 'limiting' ? limIsA : r.conversionOf === 'A';
      const given = tag === 'full_' ? 'complete, this side runs out first' : 'entered';
      const calc = givenA ? from(pB, pA, eqA, eqB) : from(pA, pB, eqB, eqA);
      set(`${tag}${givenA ? 'pA' : 'pB'}`, given);
      set(`${tag}${givenA ? 'pB' : 'pA'}`, calc.text, calc.check);
      const bonds = eqA * pA;
      set(`${tag}resA`, `${n(eqA)} × (1 − ${formatSig(pA, 4)}) / ${n(mass)} g`, (eqA * (1 - pA)) / mass);
      set(`${tag}resB`, `${n(eqB)} × (1 − ${formatSig(pB, 4)}) / ${n(mass)} g`, (eqB * (1 - pB)) / mass);
      set(`${tag}bonds`, `${n(eqA)} × ${formatSig(pA, 4)} / ${n(mass)} g`, bonds / mass);
      const by = value(`${tag}bp`) ?? 0;
      const after = mass - by;
      if (m.byproduct) {
        set(`${tag}bp`, `${n((by / m.byproduct.M) * 1000)} mmol × ${n(m.byproduct.M)} g/mol`);
        set(`${tag}mfinal`, `${n(mass)} − ${n(by)} g`, after);
      }
      for (const p of m.produces ?? []) set(`${tag}prod_${p.group}`, `${n(bonds)} mmol${p.perBond === 1 ? '' : ` × ${p.perBond}`} / ${n(after)} g`, (bonds * p.perBond) / after);
      const left = N0 - bonds;
      set(`${tag}Xn`, `${n(N0)} / (${n(N0)} − ${n(bonds)})`, N0 / left);
      const nu = value(`${tag}nu`);
      const mu = value(`${tag}mu`);
      const xi = value(`${tag}xi`);
      if (nu !== undefined && mu !== undefined) set(`${tag}xi`, `${n(nu)} − ${n(mu)}`, nu - mu);
      if (nu) set(`${tag}Mc`, `1000 / ${n(nu)}`, 1000 / nu);
      const { networkDensity: rho, temperatureK: T } = f.analysis;
      if (nu && rho) {
        set(`${tag}nuV`, `${n(nu)} × ${rho} g/mL × 1000`, nu * rho * 1000);
        if (T) {
          const G = (nu * rho * 8.31446261815324 * T) / 1000;
          set(`${tag}Gaff`, `νₑRT = ${n(nu * rho * 1000)} × 8.3145 × ${T} K`, G);
          if (xi !== undefined) set(`${tag}Gph`, `ξRT = ${n(xi * rho * 1000)} × 8.3145 × ${T} K`, (xi * rho * 8.31446261815324 * T) / 1000);
          set(`${tag}E`, `3 × ${formatSig(G, 4)}`, 3 * G);
        }
      }
    }
    return out;
  }

  const P = on(m.mechanism === 'self' ? 'A' : 'poly');
  const eq = sum(P.map((s) => s.eq));
  const mol = sum(P.map((s) => s.mol ?? 0));
  const known = P.length > 0 && P.every((s) => s.mol);
  if (P.length) for (const k of ['eq', 'ccEq']) set(k, share(P), eq);
  if (known) {
    const w = sum(P.map((s) => (s.eq * s.eq) / s.mol!));
    set('fn', `Σnf / Σn = ${n(eq)} / ${n(mol)}`, eq / mol);
    set('fw', `Σnf² / Σnf = ${n(w)} / ${n(eq)}`, w / eq);
    if (m.mechanism === 'self') set('gel', `1 / (${formatSig(w / eq, 4)} − 1)`, 1 / (w / eq - 1));
    if (m.mechanism === 'trimerization') set('gel', `1 / (2 × (${formatSig(w / eq, 4)} − 1))`, 1 / (2 * (w / eq - 1)));
    if (m.mechanism === 'chain') {
      const xl = P.filter((s) => s.eq / s.mol! >= 2 - 1e-9);
      set('xlMol', `100 × ${n(sum(xl.map((s) => s.mol!)))} / ${n(mol)} mmol`, (100 * sum(xl.map((s) => s.mol!))) / mol);
      set('xlCC', `100 × ${n(sum(xl.map((s) => s.eq)))} / ${n(eq)} mmol`, (100 * sum(xl.map((s) => s.eq))) / eq);
    }
  }
  if (m.mechanism === 'chain') {
    set('ccConcTot', `${n(eq)} / ${n(ev.totals.total)} g`, eq / ev.totals.total);
    const ini = sum(f.lines.map((l, i) => (l.role === 'initiator' ? (ev.lines[i].moles ?? 0) * 1000 : 0)));
    if (ini > 0 && eq > 0) set('initRatio', `100 × ${n(ini)} / ${n(eq)} mmol`, (100 * ini) / eq);
  }
  if (m.mechanism === 'living') {
    const sites = (ev.reactions[reactionId]?.eqCta ?? 0) * 1000;
    if (known && sites > 0) set('MtoC', `${n(mol)} / ${n(sites)} mmol`, mol / sites);
    const agent = sum(ev.lines.map((l) => ((l.eq[reactionId]?.cta ?? 0) > 0 ? (l.moles ?? 0) * 1000 : 0)));
    for (const [key, role] of [['ItoC', 'initiator'], ['CatToC', 'catalyst']] as const) {
      const amount = sum(f.lines.map((l, i) => (l.role === role ? (ev.lines[i].moles ?? 0) * 1000 : 0)));
      if (agent > 0 && amount > 0) set(key, `${n(amount)} / ${n(agent)} mmol`, amount / agent);
    }
    const target = value('MtoC');
    if (target !== undefined && r.conversion !== undefined && !r.lineConversions) set('DP', `${formatSig(r.conversion, 4)} × ${n(target)}`, r.conversion * target);
  }
  return out;
}

/** Workings of the results that belong to the whole batch. */
export function batchWorkings(f: Formulation, res: CalculationResult): Workings {
  const out: Workings = new Map();
  const ev = res.evaluation;
  if (!ev) return out;
  const t = ev.totals;
  const set = (key: string, text: string, check?: number) => void out.set(key, { text, check });
  const short = (i: number) => f.lines[i].chemical.abbreviation || f.lines[i].chemical.name;
  const withRole = (...roles: string[]) => f.lines.flatMap((l, i) => (roles.includes(l.role) && ev.lines[i].mass > 0 ? [short(i)] : []));
  set('total', 'sum of all weighed materials', sum(ev.lines.map((l) => l.mass)));
  if (withRole('reactive').length) set('reactive', names(withRole('reactive')));
  set('solvent', t.solvent > 0 ? names(ev.lines.flatMap((l, i) => (l.solventMass > 0 ? [short(i)] : []))) : 'none in the recipe');
  set('solids', t.solvent > 0 ? 'without the solvent' : 'nothing evaporates');
  set('solidsPct', `100 × ${n(t.solids)} / ${n(t.total)} g`, (100 * t.solids) / t.total);
  const resin = f.resinLineIds ? f.lines.flatMap((l, i) => (f.resinLineIds!.includes(l.id) ? [short(i)] : [])) : withRole('reactive', 'polymer');
  if (resin.length) set('resin', names(resin));
  if (t.volume) {
    set('volume', terms(ev.lines.flatMap((l, i) => (l.volume ? [`${short(i)} ${formatSig(l.volume, 4)}`] : []))), sum(ev.lines.map((l) => l.volume ?? 0)));
    set('density', `${n(t.total)} g / ${n(t.volume)} mL`, t.total / t.volume);
  }
  if (Number.isFinite(t.retained) && t.retained > 0 && t.retainedLiquid > 0) set('gelLiquidPct', `100 × ${n(t.retainedLiquid)} / ${n(t.retained)} g`, (100 * t.retainedLiquid) / t.retained);
  const vs = res.composition?.flatMap((s) => s.items).find((x) => x.key === 'volSolids')?.value;
  if (vs !== undefined && f.analysis.wetFilmThickness) set('dft', `${f.analysis.wetFilmThickness} µm × ${formatSig(vs, 4)} %`, (f.analysis.wetFilmThickness * vs) / 100);
  f.lines.forEach((l, i) => {
    const mol = ev.lines[i].moles;
    if (mol !== undefined) set(`cat_${l.id}`, `${n(mol * 1000)} mmol / ${n(t.solids || t.total)} g dry`, (mol * 1000) / (t.solids || t.total));
  });
  return out;
}
