/**
 * Pure polymer-network mathematics (no formulation objects): Carothers, Flory–Stockmayer,
 * Macosko–Miller recursive models and Mayo–Lewis copolymerization. Every function documents its
 * equation; see SCIENTIFIC_METHODS.md for derivations and references.
 */

export interface Species {
  /** mol of molecules */
  n: number;
  /** reactive sites per molecule in this reaction (functionality) */
  f: number;
  /** molar mass of the molecule (g/mol) */
  M: number;
}

export const R_GAS = 8.314462618; // J/(mol·K)

/** Σ n f */
export const sitesOf = (s: Species[]) => s.reduce((a, x) => a + x.n * x.f, 0);
export const moleculesOf = (s: Species[]) => s.reduce((a, x) => a + x.n, 0);
export const massOf = (s: Species[]) => s.reduce((a, x) => a + x.n * x.M, 0);

/** Molecule-number-average functionality f_n = Σ n f / Σ n. */
export function fNumberAvg(s: Species[]): number | undefined {
  const N = moleculesOf(s);
  return N > 0 ? sitesOf(s) / N : undefined;
}

/** Group-weighted (weight-average) functionality f_w = Σ n f² / Σ n f. */
export function fWeightAvg(s: Species[]): number | undefined {
  const F = sitesOf(s);
  return F > 0 ? s.reduce((a, x) => a + x.n * x.f * x.f, 0) / F : undefined;
}

/** Branching factor B = Σ n f (f − 1) / Σ n f = f_w − 1 (Stockmayer). */
export function branchingFactor(s: Species[]): number | undefined {
  const F = sitesOf(s);
  return F > 0 ? s.reduce((a, x) => a + x.n * x.f * (x.f - 1), 0) / F : undefined;
}

/** Linear Carothers equation with stoichiometric imbalance: Xn = (1 + r)/(1 + r − 2 r p). */
export function carothersLinearXn(r: number, p: number): number {
  return (1 + r) / (1 + r - 2 * r * p);
}

/**
 * Ideal A–B gel point (Flory–Stockmayer for functionality mixtures):
 *   p_A p_B B_A B_B = 1, with p_B = r p_A when A is limiting (r = eq_A/eq_B ≤ 1).
 *   → p_lim,c = 1 / sqrt(r B_A B_B)
 * Returns conversions of the limiting and excess populations at the gel point, or reachable=false.
 */
export function floryStockmayerAB(
  eqLim: number,
  eqEx: number,
  BLim: number,
  BEx: number,
): { pLim: number; pEx: number; reachable: boolean; criterionAtFull: number } {
  const r = eqLim / eqEx;
  const prod = r * BLim * BEx;
  const pLim = prod > 0 ? 1 / Math.sqrt(prod) : Infinity;
  return { pLim, pEx: r * pLim, reachable: pLim <= 1 + 1e-12 && Number.isFinite(pLim), criterionAtFull: r * BLim * BEx };
}

/**
 * Carothers/Pinner mean-field gel point for A–B systems with imbalance:
 *   f_av = 2 eq_lim / N_total ;  p_c = 2 / f_av  (conversion of the limiting group).
 */
export function carothersPinnerGel(eqLim: number, totalMolecules: number): { fav: number; pc: number; reachable: boolean } {
  const fav = (2 * eqLim) / totalMolecules;
  const pc = 2 / fav;
  return { fav, pc, reachable: pc <= 1 + 1e-12 };
}

/**
 * Number-average degree of polymerization from molecule counting for an ideal (tree-like,
 * no cyclization) system: each bond reduces the number of molecules by one.
 *   Xn = N0 / (N0 − bonds) ; Mn = (m0 − m_byproduct) / (N0 − bonds)
 * Valid up to the gel point. Reduces to the Carothers equation for linear AA + BB systems.
 */
export function moleculeCountingXn(N0: number, bonds: number, m0: number, mByproduct: number) {
  const N = N0 - bonds;
  return { Xn: N0 / N, Mn: (m0 - mByproduct) / N, molecules: N };
}

/**
 * Pre-gel weight-average molar mass for A_f/B_g mixtures (Macosko & Miller 1976, Eqs. for
 * E(W_A^out), E(W_B^out)):
 *   X = E(W_A^out) = p_A [M̄_B + (g_w − 1) Y],  Y = E(W_B^out) = p_B [M̄_A + (f_w − 1) X]
 *   M̄_A = Σ a_i M_i (a_i: site fraction), Mw = Σ w_i (M_i + f_i X) + Σ w_j (M_j + g_j Y)
 * No byproduct correction (addition reactions only).
 */
export function macoskoMillerMwAB(A: Species[], B: Species[], pA: number, pB: number): number | undefined {
  const FA = sitesOf(A);
  const FB = sitesOf(B);
  if (FA <= 0 || FB <= 0) return undefined;
  const MbarA = A.reduce((s, x) => s + (x.n * x.f * x.M) / FA, 0);
  const MbarB = B.reduce((s, x) => s + (x.n * x.f * x.M) / FB, 0);
  const BA = branchingFactor(A)!;
  const BB = branchingFactor(B)!;
  const denom = 1 - pA * pB * BA * BB;
  if (denom <= 0) return Infinity;
  const X = (pA * (MbarB + BB * pB * MbarA)) / denom;
  const Y = (pB * (MbarA + BA * pA * MbarB)) / denom;
  const mass = massOf(A) + massOf(B);
  const term = (S: Species[], Z: number) => S.reduce((s, x) => s + ((x.n * x.M) / mass) * (x.M + x.f * Z), 0);
  return term(A, X) + term(B, Y);
}

/** Pre-gel Mw for an A_f homo-reaction (A–A): X = p [M̄ + (f_w − 1) X]. */
export function macoskoMillerMwAA(A: Species[], p: number): number | undefined {
  const F = sitesOf(A);
  if (F <= 0) return undefined;
  const Mbar = A.reduce((s, x) => s + (x.n * x.f * x.M) / F, 0);
  const B = branchingFactor(A)!;
  const denom = 1 - p * B;
  if (denom <= 0) return Infinity;
  const X = (p * Mbar) / denom;
  const mass = massOf(A);
  return A.reduce((s, x) => s + ((x.n * x.M) / mass) * (x.M + x.f * X), 0);
}

function fixedPoint(step: (x: number[]) => number[], x0: number[], tol = 1e-13, maxIter = 2_000_000): number[] {
  let x = x0;
  for (let k = 0; k < maxIter; k++) {
    const y = step(x);
    let d = 0;
    for (let i = 0; i < x.length; i++) d = Math.max(d, Math.abs(y[i] - x[i]));
    x = y;
    if (d < tol) break;
  }
  return x;
}

export interface PostGel {
  /** Probability that looking out from a site leads to a finite chain. */
  PA: number;
  PB: number;
  solFraction: number;
  gelFraction: number;
  /** mol of elastically effective junctions (≥ 3 arms to the gel). */
  junctions: number;
  /** mol of elastically active network strands ν = ½ Σ m X_m. */
  strands: number;
  /** cycle rank ξ = ν − μ (phantom-network). */
  cycleRank: number;
  integerFunctionality: boolean;
}

function binom(n: number, k: number): number {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

function junctionsAndStrands(S: Species[], Pout: number) {
  let mu = 0;
  let nu2 = 0;
  for (const x of S) {
    const f = Math.round(x.f);
    for (let m = 3; m <= f; m++) {
      const Xm = x.n * binom(f, m) * Math.pow(1 - Pout, m) * Math.pow(Pout, f - m);
      mu += Xm;
      nu2 += m * Xm;
    }
  }
  return { mu, nu: nu2 / 2 };
}

/**
 * Post-gel ideal network structure for A_f/B_g mixtures (Miller & Macosko 1976):
 *   P_A = 1 − p_A + p_A Σ_j b_j P_B^{g_j − 1},  P_B = 1 − p_B + p_B Σ_i a_i P_A^{f_i − 1}
 * (smallest root in [0,1], reached by fixed-point iteration from 0)
 *   w_sol = Σ w_i P_A^{f_i} + Σ w_j P_B^{g_j}
 *   X_m = Σ n_i C(f_i, m) (1 − P_A)^m P_A^{f_i − m}  (m ≥ 3 arms leading to the gel)
 *   ν_e = ½ Σ m X_m,  μ_e = Σ X_m
 */
export function macoskoMillerPostGelAB(A: Species[], B: Species[], pA: number, pB: number): PostGel {
  const FA = sitesOf(A);
  const FB = sitesOf(B);
  const a = A.map((x) => (x.n * x.f) / FA);
  const b = B.map((x) => (x.n * x.f) / FB);
  const [PA, PB] = fixedPoint(
    ([pa, pb]) => [
      1 - pA + pA * B.reduce((s, x, j) => s + b[j] * Math.pow(pb, x.f - 1), 0),
      1 - pB + pB * A.reduce((s, x, i) => s + a[i] * Math.pow(pa, x.f - 1), 0),
    ],
    [0, 0],
  );
  const mass = massOf(A) + massOf(B);
  const sol =
    A.reduce((s, x) => s + ((x.n * x.M) / mass) * Math.pow(PA, x.f), 0) +
    B.reduce((s, x) => s + ((x.n * x.M) / mass) * Math.pow(PB, x.f), 0);
  const integer = [...A, ...B].every((x) => Math.abs(x.f - Math.round(x.f)) < 1e-6);
  const jA = junctionsAndStrands(A, PA);
  const jB = junctionsAndStrands(B, PB);
  const junctions = jA.mu + jB.mu;
  const strands = jA.nu + jB.nu;
  return { PA, PB, solFraction: sol, gelFraction: 1 - sol, junctions, strands, cycleRank: strands - junctions, integerFunctionality: integer };
}

/** Post-gel ideal structure for an A_f homo-reaction: P = 1 − p + p Σ a_i P^{f_i − 1}. */
export function macoskoMillerPostGelAA(A: Species[], p: number): PostGel {
  const F = sitesOf(A);
  const a = A.map((x) => (x.n * x.f) / F);
  const [P] = fixedPoint(([q]) => [1 - p + p * A.reduce((s, x, i) => s + a[i] * Math.pow(q, x.f - 1), 0)], [0]);
  const mass = massOf(A);
  const sol = A.reduce((s, x) => s + ((x.n * x.M) / mass) * Math.pow(P, x.f), 0);
  const j = junctionsAndStrands(A, P);
  const integer = A.every((x) => Math.abs(x.f - Math.round(x.f)) < 1e-6);
  return { PA: P, PB: P, solFraction: sol, gelFraction: 1 - sol, junctions: j.mu, strands: j.nu, cycleRank: j.nu - j.mu, integerFunctionality: integer };
}

/**
 * Terminal-model (Mayo–Lewis) instantaneous copolymer composition:
 *   F1 = (r1 f1² + f1 f2) / (r1 f1² + 2 f1 f2 + r2 f2²)
 */
export function mayoLewisF1(f1: number, r1: number, r2: number): number {
  const f2 = 1 - f1;
  const den = r1 * f1 * f1 + 2 * f1 * f2 + r2 * f2 * f2;
  return den > 0 ? (r1 * f1 * f1 + f1 * f2) / den : f1;
}

/**
 * Composition drift (Skeist equation) integrated in u = −ln(1 − X):
 *   d f1 / d u = f1 − F1(f1)
 * Returns the residual feed f1 and cumulative copolymer composition F̄1 at total conversion X.
 *   F̄1 = (f1,0 − (1 − X) f1) / X
 */
export function skeistDrift(f10: number, r1: number, r2: number, X: number, steps = 4000) {
  if (X <= 0) return { f1: f10, F1cum: mayoLewisF1(f10, r1, r2), F1inst: mayoLewisF1(f10, r1, r2) };
  const U = -Math.log(1 - Math.min(X, 1 - 1e-12));
  const h = U / steps;
  const g = (f: number) => f - mayoLewisF1(Math.min(1, Math.max(0, f)), r1, r2);
  let f = f10;
  for (let i = 0; i < steps; i++) {
    const k1 = g(f);
    const k2 = g(f + (h / 2) * k1);
    const k3 = g(f + (h / 2) * k2);
    const k4 = g(f + h * k3);
    f += (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
    f = Math.min(1, Math.max(0, f));
  }
  return { f1: f, F1cum: (f10 - (1 - X) * f) / X, F1inst: mayoLewisF1(f, r1, r2) };
}

/**
 * Meyer–Lowry closed-form conversion for given feed drift (used to validate skeistDrift):
 *   X = 1 − (f1/f10)^α ((1−f1)/(1−f10))^β ((f10−δ)/(f1−δ))^γ
 *   α = r2/(1−r2), β = r1/(1−r1), γ = (1 − r1 r2)/((1−r1)(1−r2)), δ = (1−r2)/(2 − r1 − r2)
 */
export function meyerLowryConversion(f10: number, f1: number, r1: number, r2: number): number {
  const alpha = r2 / (1 - r2);
  const beta = r1 / (1 - r1);
  const gamma = (1 - r1 * r2) / ((1 - r1) * (1 - r2));
  const delta = (1 - r2) / (2 - r1 - r2);
  return 1 - Math.pow(f1 / f10, alpha) * Math.pow((1 - f1) / (1 - f10), beta) * Math.pow((f10 - delta) / (f1 - delta), gamma);
}
