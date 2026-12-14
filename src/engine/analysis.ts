import type { Formulation, ReactionSystem } from './types';
import type { Evaluation } from './evaluate';
import { groupInventory } from './evaluate';
import { groupRegistry } from './groups';
import type { ReactionModel } from './reactions';
import {
  R_GAS,
  branchingFactor,
  carothersLinearXn,
  carothersPinnerGel,
  fNumberAvg,
  fWeightAvg,
  floryStockmayerAB,
  macoskoMillerMwAA,
  macoskoMillerMwAB,
  macoskoMillerPostGelAA,
  macoskoMillerPostGelAB,
  massOf,
  mayoLewisF1,
  moleculeCountingXn,
  moleculesOf,
  sitesOf,
  skeistDrift,
  type Species,
} from './network';

/**
 * Category of every reported result (scientific honesty requirement):
 *  exact        arithmetic on the entered quantities and properties (no model)
 *  theoretical  prediction of an idealized model under stated assumptions
 *  empirical    uses user-supplied empirical parameters (e.g. reactivity ratios)
 *  unknown      cannot be predicted from the formulation; requires experiment
 */
export type ResultKind = 'exact' | 'theoretical' | 'empirical' | 'unknown';

export interface ResultItem {
  key: string;
  label: string;
  value?: number;
  /** Display unit; value is already expressed in it. */
  unit?: string;
  text?: string;
  kind: ResultKind;
  model?: string;
  note?: string;
}

export interface ResultSection {
  title: string;
  items: ResultItem[];
}

export interface ReactionAnalysis {
  reactionId: string;
  name: string;
  model: ReactionModel;
  sections: ResultSection[];
  warnings: string[];
  /** For charts: gel conversion of the limiting group vs ratio. */
  gelCurve?: { ratio: number; pc: number | null }[];
}

const mmolPerG = (mol: number, g: number) => (g > 0 ? (mol / g) * 1000 : undefined); // mol/kg

function speciesFor(f: Formulation, ev: Evaluation, r: ReactionSystem, key: 'A' | 'B' | 'poly' | 'cta') {
  const out: (Species & { lineId: string; name: string })[] = [];
  let unknown = false;
  ev.lines.forEach((l, j) => {
    const e = l.eq[r.id];
    if (!e) return;
    const eq = e[key];
    if (eq === undefined) {
      unknown = true;
      return;
    }
    if (eq <= 0) return;
    const n = l.moles;
    const M = ev.coefficients[j].molarMass;
    if (n === undefined || M === undefined || n <= 0) {
      unknown = true;
      return;
    }
    out.push({ n, f: eq / n, M, lineId: l.lineId, name: l.name });
  });
  void f;
  return { species: out, unknown };
}


function exact(key: string, label: string, value: number | undefined, unit?: string, note?: string): ResultItem {
  return { key, label, value, unit, kind: 'exact', note };
}
function theo(key: string, label: string, value: number | undefined, unit: string | undefined, model: string, note?: string): ResultItem {
  return { key, label, value, unit, kind: 'theoretical', model, note };
}
function unknown(key: string, label: string, note: string): ResultItem {
  return { key, label, kind: 'unknown', note };
}

/** Resolve the stated conversions (p_A, p_B) of a step-growth subsystem. */
/** |a − b| with floating-point cancellation noise (relative 1e-12) removed. */
function cancelNoise(d: number, scale: number): number {
  return Math.abs(d) <= 1e-12 * Math.abs(scale) ? 0 : Math.abs(d);
}

export function stepConversions(r: ReactionSystem, eqA: number, eqB: number): { pA: number; pB: number; error?: string } | undefined {
  if (r.conversion === undefined) return undefined;
  const p = r.conversion;
  if (!(p >= 0 && p <= 1)) return { pA: NaN, pB: NaN, error: 'Conversion must be between 0 and 1.' };
  const of = r.conversionOf ?? 'limiting';
  const side = of === 'limiting' ? (eqA <= eqB ? 'A' : 'B') : of;
  if (side === 'A') {
    const pB = (p * eqA) / eqB;
    if (pB > 1 + 1e-12) return { pA: p, pB, error: `A conversion of ${p} would require consuming more than all B groups (p_B = ${pB.toFixed(4)}).` };
    return { pA: p, pB };
  }
  const pA = (p * eqB) / eqA;
  if (pA > 1 + 1e-12) return { pA, pB: p, error: `A conversion of ${p} would require consuming more than all A groups (p_A = ${pA.toFixed(4)}).` };
  return { pA, pB: p };
}

/** The pure step-growth thiol–ene model cannot resolve competing radical propagation. */
function mixedThiolEneScope(f: Formulation, ev: Evaluation, r: ReactionSystem, model: ReactionModel): string | undefined {
  if (model.id !== 'thiol_ene') return undefined;
  const ambiguous = ev.lines.filter((l, j) => l.mass > 0 && l.eq[r.id] && f.lines[j].chemical.groups.some(g =>
    ['acrylate', 'methacrylate', 'vinyl'].includes(g.group) && (g.count !== 0 || g.ew !== undefined)));
  if (!ambiguous.length) return undefined;
  return `${ambiguous.map(l => '"' + l.name + '"').join(', ')}: these (meth)acrylate or generic vinyl/styrenic groups may undergo competing radical homopolymerization (mixed-mode step/chain growth). The pure step-growth model cannot resolve group consumption, gelation or network structure for this formulation. Initial feed equivalents remain calculable; use a model justified for the actual mechanism.`;
}

function analyzeStep(f: Formulation, ev: Evaluation, r: ReactionSystem, model: ReactionModel): ReactionAnalysis {
  const warnings: string[] = [];
  const sections: ResultSection[] = [];
  const tot = ev.reactions[r.id];
  const A = speciesFor(f, ev, r, 'A');
  const B = speciesFor(f, ev, r, 'B');
  const eqA = tot.eqA;
  const eqB = tot.eqB;
  const labA = model.sideA?.label ?? 'A';
  const labB = model.sideB?.label ?? 'B';
  const participating = ev.lines.filter((l) => l.eq[r.id] && ((l.eq[r.id].A ?? 0) > 0 || (l.eq[r.id].B ?? 0) > 0));
  const reactingMass = participating.reduce((s, l) => s + l.activeMass, 0);

  // Inert lines in the subsystem (marked reactive but no groups for this reaction)
  ev.lines.forEach((l) => {
    const e = l.eq[r.id];
    if (e && (e.A ?? 1) === 0 && (e.B ?? 1) === 0) {
      warnings.push(`"${l.name}" is assigned to "${r.name}" but has no ${labA} or ${labB} groups: it does not take part in this reaction.`);
    }
  });

  // --- Stoichiometry (exact)
  const stoich: ResultItem[] = [];
  stoich.push(exact('eqA', `${labA} equivalents`, eqA === undefined ? undefined : eqA * 1000, 'meq'));
  stoich.push(exact('eqB', `${labB} equivalents`, eqB === undefined ? undefined : eqB * 1000, 'meq'));
  if (tot.ratio !== undefined) {
    stoich.push(exact('ratio', `Ratio ${tot.ratioName}`, tot.ratio, ''));
    stoich.push(
      exact(
        'r',
        'Stoichiometric imbalance r (limiting/excess)',
        tot.r,
        '',
        tot.limiting === 'balanced' ? 'Balanced' : `Limiting population: ${tot.limiting === 'A' ? labA : labB}`,
      ),
    );
    stoich.push(exact('excess', `Excess ${tot.limiting === 'A' ? labB : labA} groups`, mmolPerG(cancelNoise(eqA! - eqB!, Math.max(eqA!, eqB!)), reactingMass), 'mmol/g', 'per g of reacting components'));
  }
  stoich.push(exact('concA', `${labA} concentration`, eqA !== undefined ? mmolPerG(eqA, reactingMass) : undefined, 'mmol/g', 'per g of reacting components'));
  stoich.push(exact('concB', `${labB} concentration`, eqB !== undefined ? mmolPerG(eqB, reactingMass) : undefined, 'mmol/g', 'per g of reacting components'));
  sections.push({ title: 'Functional group balance', items: stoich });
  const scope = mixedThiolEneScope(f, ev, r, model);
  if (scope) {
    // Feed counts remain exact; no claims about limiting group after reaction or residual sites.
    warnings.push(scope);
    sections.push({ title: 'Model applicability', items: [unknown('network', 'Gel point, molar mass and network structure', scope)] });
    return { reactionId: r.id, name: r.name, model, sections, warnings };
  }


  if (A.unknown || B.unknown) {
    warnings.push('Functionality-based predictions need the molar mass (or EW and group count) of every reacting component.');
  }
  if (eqA === undefined || eqB === undefined || !(eqA > 0) || !(eqB > 0)) {
    if (eqA === 0 || eqB === 0) warnings.push(`No ${eqA === 0 ? labA : labB} groups are present: no ${model.name} reaction can occur.`);
    return { reactionId: r.id, name: r.name, model, sections, warnings };
  }

  // AB molecules (both groups on one molecule)
  const abLines = ev.lines.filter((l) => l.eq[r.id] && (l.eq[r.id].A ?? 0) > 0 && (l.eq[r.id].B ?? 0) > 0);
  const hasAB = abLines.length > 0;
  if (hasAB) {
    warnings.push(
      `${abLines.map((l) => `"${l.name}"`).join(', ')} carries both ${labA} and ${labB} groups (AB-type). The two-population Flory–Stockmayer/Macosko–Miller models are not applied; molecule-counting Xn remains valid.`,
    );
  }

  // --- Functionality
  const fun: ResultItem[] = [];
  const allSpecies = new Map<string, { n: number; f: number }>();
  for (const s of [...A.species, ...B.species]) {
    const prev = allSpecies.get(s.lineId);
    allSpecies.set(s.lineId, { n: s.n, f: (prev?.f ?? 0) + s.f });
  }
  const N0 = [...allSpecies.values()].reduce((s, x) => s + x.n, 0);
  const funcOK = !A.unknown && !B.unknown;
  if (funcOK) {
    fun.push(exact('fnA', `Molecule-number-average f_n (${labA})`, fNumberAvg(A.species), ''));
    fun.push(exact('fwA', `Group-weighted f_w (${labA})`, fWeightAvg(A.species), ''));
    fun.push(exact('BA', `Branching factor B_${labA} = Σnf(f−1)/Σnf`, branchingFactor(A.species), ''));
    fun.push(exact('fnB', `Molecule-number-average f_n (${labB})`, fNumberAvg(B.species), ''));
    fun.push(exact('fwB', `Group-weighted f_w (${labB})`, fWeightAvg(B.species), ''));
    fun.push(exact('BB', `Branching factor B_${labB}`, branchingFactor(B.species), ''));
    fun.push(exact('fnAll', 'Overall molecule-number-average functionality', N0 > 0 ? (eqA + eqB) / N0 : undefined, '', 'Σ sites / Σ molecules'));
    const xl = [...A.species, ...B.species].filter((s) => s.f >= 3 - 1e-9);
    const xlMol = xl.reduce((s, x) => s + x.n, 0);
    fun.push(
      exact('xlConc', 'Nominal crosslinker molecule concentration (f ≥ 3)', mmolPerG(xlMol, reactingMass), 'mmol/g', 'Molecules able to become junctions. Not an effective crosslink density.'),
    );
    const nonint = [...A.species, ...B.species].filter((s) => Math.abs(s.f - Math.round(s.f)) > 1e-6);
    if (nonint.length) {
      warnings.push(
        `Non-integer functionality for ${nonint.map((s) => `"${s.name}" (f = ${s.f.toFixed(3)})`).join(', ')} (measured EW vs molar mass). It is treated as a single species with average f; the true functionality distribution is unknown, so gel-point and network predictions are approximate.`,
      );
    }
  }
  sections.push({ title: 'Functionality (reaction-specific)', items: fun });

  // --- Gelation
  const gel: ResultItem[] = [];
  const limIsA = eqA <= eqB;
  const eqLim = Math.min(eqA, eqB);
  const eqEx = Math.max(eqA, eqB);
  let fsResult: ReturnType<typeof floryStockmayerAB> | undefined;
  if (funcOK && !hasAB) {
    const BA = branchingFactor(A.species)!;
    const BB = branchingFactor(B.species)!;
    fsResult = floryStockmayerAB(eqLim, eqEx, limIsA ? BA : BB, limIsA ? BB : BA);
    const pAc = limIsA ? fsResult.pLim : fsResult.pEx;
    const pBc = limIsA ? fsResult.pEx : fsResult.pLim;
    if (BA * BB <= 1 + 1e-12 && BA <= 1 + 1e-12 && BB <= 1 + 1e-12) {
      gel.push({
        key: 'fsGel',
        label: 'Ideal gel point (Flory–Stockmayer)',
        kind: 'theoretical',
        model: 'Flory–Stockmayer',
        text: 'No gelation: no component has f ≥ 3 (linear/branched-free system).',
      });
    } else if (fsResult.reachable) {
      gel.push(theo('pAc', `Gel conversion p_${labA},c`, pAc, '', 'Flory–Stockmayer', 'p_A p_B B_A B_B = 1, ideal (no cyclization)'));
      gel.push(theo('pBc', `Gel conversion p_${labB},c`, pBc, '', 'Flory–Stockmayer'));
    } else {
      gel.push({
        key: 'fsGel',
        label: 'Ideal gel point (Flory–Stockmayer)',
        kind: 'theoretical',
        model: 'Flory–Stockmayer',
        text: `Not reachable: even at complete conversion of the limiting ${limIsA ? labA : labB} groups, r·B_A·B_B = ${fsResult.criterionAtFull.toFixed(4)} < 1.`,
      });
    }
  }
  if (funcOK && N0 > 0) {
    const cp = carothersPinnerGel(eqLim, N0);
    gel.push(
      cp.reachable
        ? theo('carGel', `Carothers/Pinner gel conversion (limiting ${limIsA ? labA : labB})`, cp.pc, '', 'Carothers (mean-field)', `f_av = 2·eq_lim/N = ${cp.fav.toFixed(4)}; higher than Flory–Stockmayer (number-average criterion)`)
        : { key: 'carGel', label: 'Carothers/Pinner gel point', kind: 'theoretical', model: 'Carothers (mean-field)', text: `Not reached (f_av = ${cp.fav.toFixed(4)} ≤ 2).` },
    );
  }
  gel.push(unknown('vitrification', 'Vitrification / maximum attainable conversion', 'Depends on Tg evolution and cure temperature; not predicted from stoichiometry.'));
  sections.push({ title: 'Gelation (ideal theories)', items: gel });

  // --- Conversion-dependent
  const conv = stepConversions(r, eqA, eqB);
  const byproductPerBond =
    model.byproduct && participating.length
      ? (() => {
          // byproduct released per A site reacted (sites carrying byproduct are on side A)
          let bp = 0;
          ev.lines.forEach((l, j) => {
            const rc = ev.coefficients[j].rx[r.id];
            if (rc) bp += rc.byproductMolPerGram * l.mass;
          });
          return bp / eqA;
        })()
      : 0;
  const evalAt = (pA: number, pB: number, tag: string, label: string) => {
    const items: ResultItem[] = [];
    const bonds = pA * eqA;
    const byMol = bonds * byproductPerBond;
    const byMass = model.byproduct ? byMol * model.byproduct.M : 0;
    const mSpecies = massOf([...allSpecies.entries()].map(([id]) => {
      const s = [...A.species, ...B.species].find((x) => x.lineId === id)!;
      return { n: s.n, f: 0, M: s.M };
    }));
    const beforeGel = !fsResult || !fsResult.reachable || (limIsA ? pA : pB) < (limIsA ? fsResult.pLim : fsResult.pLim) - 1e-12;
    items.push(theo(`${tag}pA`, `p_${labA}`, pA, '', 'Group balance', 'p_A·eq_A = p_B·eq_B'));
    items.push(theo(`${tag}pB`, `p_${labB}`, pB, '', 'Group balance'));
    items.push(theo(`${tag}resA`, `Residual ${labA} groups`, mmolPerG(eqA * (1 - pA), reactingMass), 'mmol/g', 'Ideal, no side reactions'));
    items.push(theo(`${tag}resB`, `Residual ${labB} groups`, mmolPerG(eqB * (1 - pB), reactingMass), 'mmol/g', 'Ideal, no side reactions'));
    items.push(theo(`${tag}bonds`, 'Bonds formed', mmolPerG(bonds, reactingMass), 'mmol/g', 'Ideal'));
    for (const pg of model.produces ?? []) {
      const reg = groupRegistry().get(pg.group);
      if (pg.perBond > 0)
        items.push(
          theo(`${tag}prod_${pg.group}`, `${reg?.dynamic ? 'Dynamic bonds' : 'Linkages'}: ${reg?.name ?? pg.group}`, mmolPerG(bonds * pg.perBond, reactingMass - byMass), 'mmol/g', 'Ideal', 'per g of reacted material (after byproduct loss)'),
        );
    }
    if (model.byproduct) {
      items.push(theo(`${tag}bp`, `${model.byproduct.name} generated`, byMass, 'g', 'Reaction stoichiometry', `${(byMol * 1000).toFixed(4)} mmol`));
      items.push(theo(`${tag}mfinal`, 'Reacting mass after byproduct release', reactingMass - byMass, 'g', 'Mass balance', 'Initial reacting mass minus generated byproduct'));
    }
    if (funcOK && beforeGel) {
      const mc = moleculeCountingXn(N0, bonds, mSpecies, byMass);
      items.push(theo(`${tag}Xn`, 'Number-average degree of polymerization X̄n', mc.Xn, '', 'Molecule counting (ideal)', 'Structural units = initial molecules; Xn = N₀/(N₀ − bonds)'));
      items.push(theo(`${tag}Mn`, 'Number-average molar mass M̄n', mc.Mn, 'g/mol', 'Molecule counting (ideal)', model.byproduct ? 'Byproduct mass subtracted' : undefined));
      const allLinear = [...A.species, ...B.species].every((s) => Math.abs(s.f - 2) < 1e-9);
      if (allLinear && !hasAB) {
        items.push(theo(`${tag}XnCar`, 'X̄n (Carothers, linear AA+BB)', carothersLinearXn(eqLim / eqEx, limIsA ? pA : pB), '', 'Carothers', '(1 + r)/(1 + r − 2rp)'));
      }
      if (!hasAB && !model.byproduct) {
        items.push(theo(`${tag}Mw`, 'Weight-average molar mass M̄w', macoskoMillerMwAB(A.species, B.species, pA, pB), 'g/mol', 'Macosko–Miller (ideal)'));
      } else if (model.byproduct) {
        items.push(unknown(`${tag}Mw`, 'M̄w', 'Not computed for condensation reactions (Macosko–Miller implementation without byproduct correction).'));
      }
    } else if (funcOK && !hasAB && fsResult?.reachable) {
      const pg = macoskoMillerPostGelAB(A.species, B.species, pA, pB);
      const mNet = reactingMass - byMass;
      items.push({ key: `${tag}gel`, label: 'State', kind: 'theoretical', model: 'Flory–Stockmayer', text: 'Beyond the ideal gel point (network formed)' });
      items.push(theo(`${tag}wsol`, 'Ideal sol fraction', pg.solFraction, '', 'Macosko–Miller (ideal)', 'Ideal value; measured extractables can differ (cyclization, unequal reactivity, side reactions, incomplete conversion).'));
      if (pg.integerFunctionality) {
        const nu = mmolPerG(pg.strands, mNet);
        const mu = mmolPerG(pg.junctions, mNet);
        items.push(theo(`${tag}mu`, 'Elastically effective junctions μ_e', mu, 'mmol/g', 'Macosko–Miller (ideal)', 'Junctions with ≥ 3 paths to the gel'));
        items.push(theo(`${tag}nu`, 'Elastically active strands ν_e', nu, 'mmol/g', 'Macosko–Miller (ideal)', 'Ideal estimate (loops, dangling ends and entanglements are not counted); NOT an experimentally measured crosslink density'));
        items.push(theo(`${tag}xi`, 'Cycle rank ξ = ν_e − μ_e', mmolPerG(pg.cycleRank, mNet), 'mmol/g', 'Phantom network'));
        if (nu && nu > 0) items.push(theo(`${tag}Mc`, 'Mc (ideal) = 1/ν_e', 1000 / nu, 'g/mol', 'Ideal network', 'Reacted component mass (after theoretical byproduct loss, including sol fraction) per active strand; not directly the mean molecular mass of a gel strand'));
        const rho = f.analysis.networkDensity;
        const T = f.analysis.temperatureK;
        if (rho && nu) {
          const nuV = nu * rho * 1000; // mol/m³ : mmol/g × g/mL × 1000 = mol/m³
          items.push(theo(`${tag}nuV`, 'ν_e per volume', nuV, 'mol/m³', 'Ideal network', `Using entered network density ${rho} g/mL`));
          if (T) {
            const G = (nuV * R_GAS * T) / 1e6;
            const Gph = ((mmolPerG(pg.cycleRank, mNet) ?? 0) * rho * 1000 * R_GAS * T) / 1e6;
            items.push(theo(`${tag}Gaff`, 'Shear modulus G (affine, ideal rubber)', G, 'MPa', 'Affine network G = ν_e R T', 'Only for unfilled, isotropic, rubbery (T ≫ Tg) networks in the linear regime. Not for glassy polymers, filled systems, LCEs or dynamic networks during relaxation.'));
            items.push(theo(`${tag}Gph`, 'Shear modulus G (phantom)', Gph, 'MPa', 'Phantom network G = ξ R T'));
            items.push(theo(`${tag}E`, 'Young’s modulus E ≈ 3G (affine)', 3 * G, 'MPa', 'Incompressible, linear elastic'));
          }
        }
      } else {
        items.push(unknown(`${tag}nu`, 'Elastically active strands', 'Requires integer functionality of every species (measured average f given).'));
      }
      items.push(unknown(`${tag}real`, 'Experimental crosslink density, modulus, Tg', 'Requires measurement (e.g. swelling / Flory–Rehner, rubbery-plateau DMA). Entanglements, loops and dangling chains are not in the ideal model.'));
    }
    return { title: label, items };
  };

  if (conv) {
    if (conv.error) warnings.push(conv.error);
    else sections.push(evalAt(conv.pA, conv.pB, 'p_', `At stated conversion (p_${limIsA ? labA : labB} = ${(limIsA ? conv.pA : conv.pB).toFixed(4)})`));
  }
  // Theoretical limit: complete conversion of the limiting group
  const full = evalAt(limIsA ? 1 : eqB / eqA, limIsA ? eqA / eqB : 1, 'full_', 'Theoretical limit: complete conversion of the limiting group');
  sections.push(full);
  if (!conv) {
    warnings.push('No conversion stated: conversion-dependent values are shown only as the theoretical limit at complete conversion of the limiting group.');
  }

  // Gel curve vs ratio for chart (FS, only if both sides defined and no AB)
  let gelCurve: ReactionAnalysis['gelCurve'];
  if (funcOK && !hasAB) {
    const BA = branchingFactor(A.species)!;
    const BB = branchingFactor(B.species)!;
    gelCurve = [];
    for (let k = 0; k <= 60; k++) {
      const ratio = 0.5 + k * 0.025; // eq_B/eq_A scaling of B population
      const ea = eqA;
      const eb = eqA * ratio;
      const g = floryStockmayerAB(Math.min(ea, eb), Math.max(ea, eb), ea <= eb ? BA : BB, ea <= eb ? BB : BA);
      gelCurve.push({ ratio: model.ratioNumerator === 'A' ? 1 / ratio : ratio, pc: g.reachable ? g.pLim : null });
    }
    gelCurve.sort((x, y) => x.ratio - y.ratio);
  }

  // Mechanism-specific warnings
  if (model.id === 'thiol_michael') {
    const ma = f.lines.some((l, j) => ev.lines[j].eq[r.id] && l.chemical.groups.some((g) => g.group === 'methacrylate'));
    if (ma) warnings.push('Methacrylates react very slowly in thiol-Michael additions; complete conversion is unlikely.');
  }
  if (model.stoichiometryOnly) {
    // The statistical A–B network theory does not describe this mechanism: keep the exact
    // stoichiometry and group balance, withhold gel point / molar mass / network predictions.
    const NETWORK = /(^|_)(Xn|Mn|XnCar|Mw|wsol|mu|nu|xi|Mc|nuV|Gaff|Gph|E)$|^(fsGel|carGel|pAc|pBc|gel)$/;
    for (const sec of sections) sec.items = sec.items.filter((it) => !NETWORK.test(it.key));
    sections.push({ title: 'Network predictions', items: [unknown('network', 'Gel point, molar mass and network structure', model.stoichiometryOnly)] });
    return { reactionId: r.id, name: r.name, model, sections: sections.filter((x) => x.items.length), warnings };
  }
  return { reactionId: r.id, name: r.name, model, sections, warnings, gelCurve };
}

function analyzeSelf(f: Formulation, ev: Evaluation, r: ReactionSystem, model: ReactionModel): ReactionAnalysis {
  const warnings: string[] = [];
  const sections: ResultSection[] = [];
  const A = speciesFor(f, ev, r, 'A');
  const eq = ev.reactions[r.id].eqA;
  const lab = model.sideA?.label ?? 'A';
  const mass = A.species.reduce((s, x) => s + x.n * x.M, 0);
  const items: ResultItem[] = [exact('eq', `${lab} equivalents`, eq !== undefined ? eq * 1000 : undefined, 'meq'), exact('conc', `${lab} concentration`, eq && mass ? mmolPerG(eq, mass) : undefined, 'mmol/g')];
  if (!A.unknown && A.species.length) {
    const fw = fWeightAvg(A.species)!;
    items.push(exact('fn', 'f_n', fNumberAvg(A.species), ''), exact('fw', 'f_w', fw, ''));
    const ac = fw > 2 ? 1 / (fw - 1) : undefined;
    items.push(ac !== undefined ? theo('gel', 'Ideal gel conversion α_c = 1/(f_w − 1)', ac, '', 'Flory (A_f)') : { key: 'gel', label: 'Ideal gel point', kind: 'theoretical', model: 'Flory (A_f)', text: 'No gelation (f_w ≤ 2)' });
  }
  sections.push({ title: 'Homo-condensation', items });
  if (r.conversion !== undefined && !(r.conversion >= 0 && r.conversion <= 1)) {
    warnings.push('Conversion must be between 0 and 1.');
    return { reactionId: r.id, name: r.name, model, sections, warnings };
  }
  if (r.conversion !== undefined && !A.unknown && A.species.length && eq) {
    const p = r.conversion;
    const bonds = (p * eq) / 2;
    const byMass = model.byproduct ? bonds * model.byproduct.M : 0;
    const fw = fWeightAvg(A.species)!;
    const it: ResultItem[] = [theo('bp', `${model.byproduct?.name ?? 'byproduct'} generated`, byMass, 'g', 'Stoichiometry')];
    if (fw <= 2 || p < 1 / (fw - 1)) {
      const N0 = moleculesOf(A.species);
      const mc = moleculeCountingXn(N0, bonds, mass, byMass);
      it.push(theo('Xn', 'X̄n', mc.Xn, '', 'Molecule counting (ideal)'), theo('Mn', 'M̄n', mc.Mn, 'g/mol', 'Molecule counting (ideal)'));
      if (!model.byproduct) it.push(theo('Mw', 'M̄w', macoskoMillerMwAA(A.species, p), 'g/mol', 'Macosko–Miller'));
    } else {
      const pg = macoskoMillerPostGelAA(A.species, p);
      it.push(theo('wsol', 'Ideal sol fraction', pg.solFraction, '', 'Macosko–Miller (ideal)'));
      if (pg.integerFunctionality) {
        const nu = mmolPerG(pg.strands, mass - byMass);
        it.push(theo('nu', 'Elastically active strands ν_e', nu, 'mmol/g', 'Macosko–Miller (ideal)'));
        it.push(theo('mu', 'Elastically effective junctions μ_e', mmolPerG(pg.junctions, mass - byMass), 'mmol/g', 'Macosko–Miller (ideal)'));
        if (nu && nu > 0) it.push(theo('Mc', 'Mc (ideal) = 1/ν_e', 1000 / nu, 'g/mol', 'Ideal network', 'Reacted component mass (after theoretical byproduct loss, including sol fraction) per active strand; not directly the mean molecular mass of a gel strand'));
      }
    }
    sections.push({ title: `At stated conversion p = ${p}`, items: it });
  }
  return { reactionId: r.id, name: r.name, model, sections, warnings };
}

function analyzeTrimer(f: Formulation, ev: Evaluation, r: ReactionSystem, model: ReactionModel): ReactionAnalysis {
  const P = speciesFor(f, ev, r, 'poly');
  const items: ResultItem[] = [];
  const eq = ev.reactions[r.id].eqPoly;
  const mass = P.species.reduce((s, x) => s + x.n * x.M, 0);
  items.push(exact('eq', 'Reactive group equivalents', eq !== undefined ? eq * 1000 : undefined, 'meq'));
  items.push(exact('conc', 'Group concentration', eq && mass ? mmolPerG(eq, mass) : undefined, 'mmol/g'));
  if (!P.unknown && P.species.length) {
    const fw = fWeightAvg(P.species)!;
    items.push(exact('fw', 'f_w', fw, ''));
    const ac = fw > 1 ? 1 / (2 * (fw - 1)) : undefined;
    items.push(ac !== undefined && ac <= 1 ? theo('gel', 'Ideal gel conversion α_c = 1/(2(f_w − 1))', ac, '', 'Branching theory (trimerization)') : { key: 'gel', label: 'Ideal gel point', kind: 'theoretical', model: 'Branching theory', text: 'Not reached' });
    if (r.conversion !== undefined && eq) {
      items.push(theo('rings', 'Triazine/isocyanurate rings formed', mmolPerG((r.conversion * eq) / 3, mass), 'mmol/g', 'Stoichiometry (3 groups per ring)'));
    }
  }
  return { reactionId: r.id, name: r.name, model, sections: [{ title: 'Cyclotrimerization', items }], warnings: [] };
}

function analyzeChain(f: Formulation, ev: Evaluation, r: ReactionSystem, model: ReactionModel): ReactionAnalysis {
  const warnings: string[] = [];
  const P = speciesFor(f, ev, r, 'poly');
  const eq = ev.reactions[r.id].eqPoly;
  const monoMass = P.species.reduce((s, x) => s + x.n * x.M, 0);
  const items: ResultItem[] = [];
  items.push(exact('ccEq', 'Polymerizable C=C', eq !== undefined ? eq * 1000 : undefined, 'mmol'));
  items.push(exact('ccConc', 'C=C concentration (per g monomers)', eq && monoMass ? mmolPerG(eq, monoMass) : undefined, 'mmol/g'));
  items.push(exact('ccConcTot', 'C=C concentration (per g formulation)', eq ? mmolPerG(eq, ev.totals.total) : undefined, 'mmol/g'));
  if (!P.unknown && P.species.length) {
    const nAll = moleculesOf(P.species);
    const xl = P.species.filter((s) => s.f >= 2 - 1e-9);
    const nXl = moleculesOf(xl);
    items.push(exact('xlMol', 'Crosslinker (f ≥ 2) mol% of monomer molecules', (100 * nXl) / nAll, 'mol%'));
    items.push(exact('xlConc', 'Nominal crosslinker concentration', mmolPerG(nXl, monoMass), 'mmol/g', 'Nominal — not an effective crosslink density'));
    items.push(exact('xlCC', 'C=C on crosslinkers (eq% of C=C)', (100 * sitesOf(xl)) / sitesOf(P.species), '%'));
  }
  // Initiators (role initiator)
  let nI = 0;
  let iKnown = true;
  f.lines.forEach((l, j) => {
    if (l.role === 'initiator') {
      if (ev.lines[j].moles === undefined) iKnown = false;
      else nI += ev.lines[j].moles!;
    }
  });
  if (nI > 0 || !iKnown) items.push(exact('initRatio', 'Initiator per C=C', iKnown && eq ? (100 * nI) / eq : undefined, 'mol%'));
  if (r.conversion !== undefined && eq) items.push(theo('resCC', 'Residual C=C at stated conversion', mmolPerG((1 - r.conversion) * eq, monoMass), 'mmol/g', 'Stoichiometry'));
  const unk: ResultItem[] = [
    unknown('mn', 'Molecular weight / dispersity', 'Kinetics-controlled (initiation, termination, transfer); not predicted.'),
    unknown('gel', 'Gel point', 'Chain-growth gelation depends on primary chain length and cyclization; the Flory–Stockmayer step-growth result does not apply.'),
    unknown('xld', 'Effective crosslink density', 'Requires measurement; primary cyclization, pendant C=C and trapped radicals make it differ from the nominal value.'),
  ];
  const sections: ResultSection[] = [{ title: 'Composition (chain-growth)', items }, { title: 'Not predicted from formulation', items: unk }];

  // Copolymerization (Mayo–Lewis) if configured
  const cp = f.analysis.copolymer;
  if (cp) {
    const i1 = f.lines.findIndex((l) => l.id === cp.line1);
    const i2 = f.lines.findIndex((l) => l.id === cp.line2);
    const n1 = i1 >= 0 ? ev.lines[i1].moles : undefined;
    const n2 = i2 >= 0 ? ev.lines[i2].moles : undefined;
    if (n1 !== undefined && n2 !== undefined && n1 + n2 > 0 && cp.r1 >= 0 && cp.r2 >= 0) {
      const f1 = n1 / (n1 + n2);
      const ci: ResultItem[] = [
        exact('f1', `Feed mole fraction f₁ (${ev.lines[i1].name})`, f1, ''),
        { key: 'F1', label: 'Instantaneous copolymer F₁ (initial)', value: mayoLewisF1(f1, cp.r1, cp.r2), unit: '', kind: 'empirical', model: 'Mayo–Lewis terminal model', note: `r₁ = ${cp.r1}, r₂ = ${cp.r2} (user-supplied)` },
      ];
      if (r.conversion !== undefined && r.conversion > 0) {
        const d = skeistDrift(f1, cp.r1, cp.r2, r.conversion);
        ci.push({ key: 'F1cum', label: `Cumulative copolymer F̄₁ at X = ${r.conversion}`, value: d.F1cum, unit: '', kind: 'empirical', model: 'Skeist integration of Mayo–Lewis' });
        ci.push({ key: 'f1res', label: 'Residual feed f₁', value: d.f1, unit: '', kind: 'empirical', model: 'Skeist' });
      }
      ci.push(unknown('seq', 'Sequence distribution / penultimate effects', 'Terminal model only; feed composition ≠ copolymer composition.'));
      sections.push({ title: 'Copolymer composition (two monomers)', items: ci });
    }
  }
  return { reactionId: r.id, name: r.name, model, sections, warnings };
}

function analyzeLiving(f: Formulation, ev: Evaluation, r: ReactionSystem, model: ReactionModel): ReactionAnalysis {
  const warnings: string[] = [];
  const P = speciesFor(f, ev, r, 'poly');
  const C = speciesFor(f, ev, r, 'cta');
  const items: ResultItem[] = [];
  const nM = moleculesOf(P.species);
  const ctaSites = ev.reactions[r.id].eqCta ?? 0;
  const ctaMol = moleculesOf(C.species);
  const ctaM = ctaMol > 0 ? massOf(C.species) / ctaMol : undefined;
  if (P.unknown || C.unknown) warnings.push('Molar masses of monomer and control agent are required.');
  if (!(ctaSites > 0)) {
    warnings.push('No control agent / initiator (role "control agent") in this subsystem.');
    return { reactionId: r.id, name: r.name, model, sections: [{ title: 'Ratios', items }], warnings };
  }
  if (P.species.some((s) => s.f > 1 + 1e-9)) warnings.push('Multifunctional monomer present: linear-chain DP/Mn predictions are invalid (branching/crosslinking).');
  let nI = 0;
  f.lines.forEach((l, j) => {
    if (l.role === 'initiator' && ev.lines[j].moles !== undefined) nI += ev.lines[j].moles!;
  });
  let nCat = 0;
  f.lines.forEach((l, j) => {
    if (l.role === 'catalyst' && ev.lines[j].moles !== undefined) nCat += ev.lines[j].moles!;
  });
  items.push(exact('MtoC', '[M]₀ : [control sites]₀', nM / ctaSites, '', 'Target DP per arm at full conversion'));
  if (nI > 0) items.push(exact('ItoC', '[I]₀ : [control agent]₀', nI / ctaMol, ''));
  if (nCat > 0) items.push(exact('CatToC', '[catalyst] : [control agent]₀', nCat / ctaMol, ''));
  if (ev.totals.volume) items.push({ key: 'M0', label: '[M]₀ (ideal mixing volume)', value: (nM / ev.totals.volume) * 1000, unit: 'mol/L', kind: 'theoretical', model: 'Additive volumes' });
  const monoMass = massOf(P.species);
  const Mn100 = ctaM !== undefined ? ctaM + monoMass / ctaMol : undefined;
  items.push(theo('MnFull', 'Theoretical Mn at full conversion', Mn100, 'g/mol', 'Ideal living: Mn = M_CTA + p·m_M/n_CTA'));
  const sections: ResultSection[] = [{ title: 'Ratios and targets', items }];
  if (r.conversion !== undefined || r.lineConversions) {
    const it: ResultItem[] = [];
    let incorporated = 0;
    let molIncorp = 0;
    for (const s of P.species) {
      const p = r.lineConversions?.[s.lineId] ?? r.conversion ?? 0;
      incorporated += p * s.n * s.M;
      molIncorp += p * s.n;
    }
    it.push(theo('DP', 'DP per arm', molIncorp / ctaSites, '', 'Ideal living'));
    if (ctaM !== undefined) it.push(theo('Mn', 'Theoretical M̄n', ctaM + incorporated / ctaMol, 'g/mol', 'Ideal living', 'Per control-agent molecule (whole star for multi-site agents)'));
    const { initiatorEfficiency: fe, kd, time } = f.analysis;
    if (model.id === 'raft' && nI > 0 && fe !== undefined && kd !== undefined && time !== undefined) {
      const chainsI = 2 * fe * nI * (1 - Math.exp(-kd * time));
      it.push(theo('L', 'Fraction of chains from RAFT agent (livingness estimate)', ctaSites / (ctaSites + chainsI), '', 'Moad: n_I-chains = 2 f n_I (1 − e^{−k_d t})', 'Upper estimate of initiator-derived chains (combination factor neglected)'));
    }
    it.push(unknown('D', 'Dispersity Đ / actual Mn', 'Not predicted; measure by SEC/NMR.'));
    sections.push({ title: 'At stated conversion', items: it });
  }
  return { reactionId: r.id, name: r.name, model, sections, warnings };
}

export function analyzeReaction(f: Formulation, ev: Evaluation, r: ReactionSystem): ReactionAnalysis {
  const model = ev.models[r.id];
  switch (model.mechanism) {
    case 'step':
      return analyzeStep(f, ev, r, model);
    case 'self':
      return analyzeSelf(f, ev, r, model);
    case 'trimerization':
      return analyzeTrimer(f, ev, r, model);
    case 'chain':
      return analyzeChain(f, ev, r, model);
    case 'living':
      return analyzeLiving(f, ev, r, model);
    default:
      return { reactionId: r.id, name: r.name, model, sections: [], warnings: model.mechanism === 'catalog' ? ['No numerical predictions are implemented for this reaction family (formulation calculations only).'] : [] };
  }
}

// ----------------------------------------------------------------------------------------
// Formulation-level (non-reaction) results: composition, coatings, catalysts, latent catalysts

export function formulationResults(f: Formulation, ev: Evaluation): ResultSection[] {
  const t = ev.totals;
  const gel = t.retainedLiquid > 0;
  const comp: ResultItem[] = [
    exact('total', 'Total formulation mass', t.total, 'g'),
    exact('reactive', 'Reactive component mass', t.reactive, 'g'),
    exact('solids', gel ? 'Matrix / other retained precursor mass (excluding gel medium)' : 'Dry solids (non-volatile) mass', t.solids, 'g'),
    exact('solvent', gel ? 'Processing solvent / carrier to remove' : 'Solvent / volatile carrier mass', t.solvent, 'g'),
    exact('resin', 'Resin / rubber mass (phr reference)', t.resin, 'g'),
    exact('solidsPct', gel ? 'Matrix precursor content (of initial batch)' : 'Solids content (mass)', t.total > 0 ? (100 * t.solids) / t.total : undefined, 'wt%'),
  ];
  if (gel) {
    comp.push(theo('retainedLiquid','Designated retained liquid mass',t.retainedLiquid,'g','User-stated retention','Assumes complete retention of the selected liquid fraction.'));
    if (Number.isFinite(t.retained) && t.retained > 0) comp.push(theo('gelLiquidPct','Designated liquid content of final material',100*t.retainedLiquid/t.retained,'wt%','Theoretical mass balance','Does not include unclassified liquids or retained reaction byproducts; not a swelling prediction.'));
  }
  if (Number.isFinite(t.retained) && (gel || t.retained !== t.solids)) comp.push(theo('retained', gel ? 'Theoretical final material mass' : 'Theoretical retained dry mass', t.retained, 'g', 'Stated processing and reaction extent', 'Matrix + designated retained liquid − removed condensation byproduct'));
  if (t.volume !== undefined) comp.push({ key: 'volume', label: 'Total volume (ideal mixing)', value: t.volume, unit: 'mL', kind: 'theoretical', model: 'Additive volumes' });
  else comp.push(unknown('volume', 'Total volume', 'Density missing for at least one component.'));
  if (t.volume) comp.push({ key: 'density', label: 'Mixture density (ideal mixing)', value: t.total / t.volume, unit: 'g/mL', kind: 'theoretical', model: 'Additive volumes' });
  if (t.cost !== undefined) comp.push(exact('cost', 'Material cost', t.cost, 'currency'));

  const sections: ResultSection[] = [{ title: 'Composition and mass balance', items: comp }];

  // Volume solids, composite density, PVC, film thickness — need densities
  const coat: ResultItem[] = [];
  const solidsVol = ev.lines.map((l, j) => {
    const lc = ev.coefficients[j];
    const chem = f.lines[j].chemical;
    if (lc.basis.solids * l.mass === 0) return 0;
    if (!chem.density) return undefined;
    return l.solidsMass / chem.density;
  });
  const svKnown = solidsVol.every((v) => v !== undefined);
  if (!gel && t.volume && svKnown) {
    const vs = solidsVol.reduce<number>((a, v) => a + (v ?? 0), 0);
    coat.push({ key: 'volSolids', label: 'Volume solids', value: (100 * vs) / t.volume, unit: 'vol%', kind: 'theoretical', model: 'Additive volumes (no shrinkage)' });
    coat.push({ key: 'dryDensity', label: 'Theoretical dry/composite density', value: t.solids / vs, unit: 'g/mL', kind: 'theoretical', model: 'Rule of mixtures, void-free' });
    const pig = f.lines.map((l, j) => (l.role === 'filler' ? solidsVol[j] ?? 0 : 0)).reduce((a, b) => a + b, 0);
    if (pig > 0) coat.push({ key: 'pvc', label: 'Pigment/filler volume concentration (PVC)', value: (100 * pig) / vs, unit: 'vol%', kind: 'theoretical', model: 'V_filler / V_dry' });
    if (pig > 0) coat.push({ key: 'phiFiller', label: 'Filler volume fraction in dry material', value: pig / vs, unit: '', kind: 'theoretical', model: 'Rule of mixtures' });
    if (f.analysis.wetFilmThickness) {
      coat.push({ key: 'dft', label: 'Theoretical dry film thickness', value: (f.analysis.wetFilmThickness * vs) / t.volume, unit: 'µm', kind: 'theoretical', model: 'DFT = WFT × volume solids', note: 'No shrinkage beyond solvent loss; uniform film' });
    }
    // Volatile content per litre
    const voc = f.lines.reduce((a, l, j) => a + (l.chemical.vocExempt ? 0 : ev.lines[j].solventMass), 0);
    if (t.solvent > 0) {
      coat.push({ key: 'volatile', label: 'Volatile content (excluding exempt solvents) per litre of formulation', value: (voc / t.volume) * 1000, unit: 'g/L', kind: 'theoretical', model: 'Mass of volatiles / ideal volume', note: 'Informational estimate. Not a regulatory VOC determination (method, exempt list and reaction volatiles not considered).' });
    }
  }
  if (coat.length) sections.push({ title: 'Volume-based (coatings / composites)', items: coat });

  // Catalysts and latent catalysts
  const cat: ResultItem[] = [];
  f.lines.forEach((l, j) => {
    if (l.role !== 'catalyst' && l.role !== 'initiator') return;
    const n = ev.lines[j].moles;
    if (n === undefined) return;
    cat.push(exact(`cat_${l.id}`, `${ev.lines[j].name} concentration`, mmolPerG(n, t.solids || t.total), 'mmol/g', 'per g dry solids'));
    const lat = l.chemical.latent;
    if (lat) {
      const y = f.reactions.map((r) => r.activationYield?.[l.id]).find((x) => x !== undefined);
      const released = n * lat.perMolecule;
      cat.push(
        y !== undefined
          ? theo(`lat_${l.id}`, `Released ${lat.releasedSpecies}`, released * y * 1000, 'mmol', 'Stated activation yield', `Yield ${y} (user-specified)`)
          : theo(`lat_${l.id}`, `Released ${lat.releasedSpecies} (maximum, 100 % activation assumed)`, released * 1000, 'mmol', 'Theoretical maximum', 'Actual activation yield unknown — state it on the reaction subsystem'),
      );
    }
  });
  if (cat.length) sections.push({ title: 'Catalysts and initiators', items: cat });
  return sections;
}

// ----------------------------------------------------------------------------------------
// Functional group ledger (sequential by stage)

export interface LedgerRow {
  group: string;
  name: string;
  initial: number; // mol of groups
  /** Fraction of reactive sites of this group population remaining after all stages. */
  remainingFraction: number;
  produced: number; // mol of groups produced
  dynamic: boolean;
}

export interface Ledger {
  rows: LedgerRow[];
  byproducts: { name: string; mol: number; mass: number; fate: string; stage: number }[];
  stagesUsed: { reaction: string; conversionStated: boolean; bonds: number }[];
  notes: string[];
}

export function groupLedger(f: Formulation, ev: Evaluation): Ledger {
  const reg = groupRegistry();
  const unresolved = f.reactions.map(r => mixedThiolEneScope(f, ev, r, ev.models[r.id])).filter((x): x is string => !!x);
  if (unresolved.length) return { rows: [], byproducts: [], stagesUsed: [], notes: ['Staged group-consumption ledger is withheld because at least one subsystem has an unresolved mixed radical mechanism. Initial feed equivalents are available in the reaction analysis.', ...unresolved] };
  const invalidLedger=(message:string):Ledger=>({rows:[],byproducts:[],stagesUsed:[],notes:['Group-consumption ledger is withheld: '+message]});
  for(const r of f.reactions) {
    if(r.conversion!==undefined && !(r.conversion>=0 && r.conversion<=1))
      return invalidLedger(`"${r.name}": conversion must be between 0 and 1.`);
  }
  const groups = new Set<string>();
  f.lines.forEach((l) => l.chemical.groups.forEach((g) => groups.add(g.group)));
  const inv = new Map<string, { initial: number; frac: number; produced: number }>();
  for (const g of groups) {
    const n = groupInventory(f, ev, g);
    inv.set(g, { initial: n ?? NaN, frac: 1, produced: 0 });
  }
  const notes: string[] = [];
  for (const l of f.lines) {
    if (l.chemical.ahew !== undefined && l.chemical.ahew > 0 &&
        !l.chemical.groups.some(g => g.group === 'amine_primary' || g.group === 'amine_secondary')) {
      notes.push(`"${l.chemical.name}": AHEW defines N–H reactive equivalents, not the primary/secondary amine group inventory. The group ledger cannot report that distribution; staged consumption involving these unknown groups is not resolved.`);
    }
  }
  const byproducts: Ledger['byproducts'] = [];
  const stagesUsed: Ledger['stagesUsed'] = [];
  const sorted = [...f.reactions].sort((a, b) => a.stage - b.stage);
  const consumers = new Map<string, number>();
  for (const r of sorted) {
    const m = ev.models[r.id];
    const sides = m.mechanism === 'step' ? [m.sideA, m.sideB] : m.mechanism === 'self' ? [m.sideA] : m.polymerizable ? [{ label: 'poly', sites: m.polymerizable }] : [];
    for (const s of sides) for (const st of s?.sites ?? []) consumers.set(st.group, (consumers.get(st.group) ?? 0) + 1);
  }
  for (const [g, c] of consumers) if (c > 1 && inv.has(g)) notes.push(`${reg.get(g)?.name ?? g} can be consumed by more than one subsystem (dual cure): stages consume the groups remaining after earlier stages; each subsystem's network analysis uses the initial inventory.`);

  for (const r of sorted) {
    const m = ev.models[r.id];
    // available sites on each side from lines in this subsystem, scaled by remaining fraction
    const sideAvail = (sites: { group: string; sites: number }[] | undefined, key: 'A' | 'B' | 'poly') => {
      let total = 0;
      ev.lines.forEach((l) => {
        const e = l.eq[r.id];
        if (!e) return;
        const v = e[key] ?? 0;
        if (v <= 0) return;
        // weight by remaining fraction of the groups on this side (equal reactivity)
        const gs = (sites ?? []).filter((s) => f.lines.find((x) => x.id === l.lineId)!.chemical.groups.some((g) => g.group === s.group));
        const frac = gs.length ? gs.reduce((a, s) => a + (inv.get(s.group)?.frac ?? 1), 0) / gs.length : 1;
        total += v * frac;
      });
      return total;
    };
    let bonds = 0;
    const stated = r.conversion !== undefined;
    if (m.mechanism === 'step') {
      const a = sideAvail(m.sideA?.sites, 'A');
      const b = sideAvail(m.sideB?.sites, 'B');
      const totals=ev.reactions[r.id];
      if(stated && (totals.eqA===undefined || totals.eqB===undefined))
        return invalidLedger(`"${r.name}": required initial side equivalents are unknown.`);
      if(stated && r.conversion!>0 && (!(a>0) || !(b>0)))
        return invalidLedger(`"${r.name}": positive conversion requires available sites on both sides at this stage.`);
      if (a > 0 && b > 0) {
        const lim = Math.min(a, b);
        const conv = stepConversions(r, a, b);
        if(conv?.error)return invalidLedger(`"${r.name}": ${conv.error}`);
        bonds = conv ? Math.min(lim,conv.pA * a) : lim;
        for (const st of m.sideA?.sites ?? []) {
          const x = inv.get(st.group);
          if (x) x.frac *= 1 - bonds / a;
        }
        for (const st of m.sideB?.sites ?? []) {
          const x = inv.get(st.group);
          if (x) x.frac *= 1 - bonds / b;
        }
        if (m.byproduct) {
          let bp = 0;
          ev.lines.forEach((l, j) => {
            const rc = ev.coefficients[j].rx[r.id];
            if (rc) bp += rc.byproductMolPerGram * l.mass;
          });
          const mol = (bonds / (ev.reactions[r.id].eqA || 1)) * bp;
          byproducts.push({ name: m.byproduct.name, mol, mass: mol * m.byproduct.M, fate: r.byproductFate ?? 'removed', stage: r.stage });
        }
      }
    } else if (m.mechanism === 'self' || m.mechanism === 'trimerization' || m.mechanism === 'chain' || m.mechanism === 'living') {
      const key = m.mechanism === 'self' ? 'A' : 'poly';
      const sites = m.mechanism === 'self' ? m.sideA?.sites : m.polymerizable;
      const a = sideAvail(sites, key);
      if(stated && r.conversion!>0 && !(a>0))
        return invalidLedger(`"${r.name}": positive conversion requires available reactive sites at this stage.`);
      if (stated && a > 0) {
        const consumed = r.conversion! * a;
        bonds = m.mechanism === 'self' ? consumed / 2 : consumed;
        for (const st of sites ?? []) {
          const x = inv.get(st.group);
          if (x) x.frac *= 1 - r.conversion!;
        }
        if (m.byproduct && m.mechanism === 'self') byproducts.push({ name: m.byproduct.name, mol: bonds, mass: bonds * m.byproduct.M, fate: r.byproductFate ?? 'removed', stage: r.stage });
      }
    }
    for (const pg of m.produces ?? []) {
      if (pg.perBond <= 0) continue;
      const x = inv.get(pg.group) ?? { initial: 0, frac: 1, produced: 0 };
      x.produced += bonds * pg.perBond;
      inv.set(pg.group, x);
    }
    stagesUsed.push({ reaction: r.name, conversionStated: stated, bonds });
    if (!stated && (m.mechanism === 'step')) notes.push(`"${r.name}": no conversion stated — complete conversion of the limiting group used in the ledger (theoretical limit).`);
  }
  const rows: LedgerRow[] = [...inv.entries()].map(([g, x]) => ({
    group: g,
    name: reg.get(g)?.name ?? g,
    initial: x.initial,
    remainingFraction: x.frac,
    produced: x.produced,
    dynamic: !!reg.get(g)?.dynamic,
  }));
  return { rows, byproducts, stagesUsed, notes };
}
