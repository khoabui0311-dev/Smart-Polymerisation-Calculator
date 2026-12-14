/**
 * INDEPENDENT AUDIT — WP1 (targets and solver). Not part of the product.
 * Reference values are computed here from atomic weights and closed-form algebra, not from engine output.
 */
import { describe, it, expect } from 'vitest';
import { C, calculate, newFormulation, newLine, solveFormulation } from '../src/engine';
import { builtinLibrary } from '../src/engine/library';
import { compileConstraints } from '../src/engine/solver';
import type { Formulation } from '../src/engine/types';

const AW: Record<string, number> = { C: 12.011, H: 1.008, N: 14.007, O: 15.999 };
const M = (formula: string) => [...formula.matchAll(/([A-Z][a-z]?)(\d*)/g)].reduce((s, [, el, n]) => s + AW[el] * (n ? +n : 1), 0);
const lib = builtinLibrary();
const chem = (id: string, patch: object = {}) => ({ ...structuredClone(lib.find((c) => c.id === 'builtin_' + id)!), ...patch });
const rel = (a: number, b: number) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);

/** Independent post-solution check: every compiled constraint row must hold at the reported masses. */
function maxRelResidual(f: Formulation, masses: number[]) {
  const s = solveFormulation(f);
  const { rows } = compileConstraints(f, s.coefficients);
  let worst = 0;
  for (const r of rows) {
    const lhs = r.coeffs.reduce((a, c, j) => a + c * masses[j], 0);
    const scale = Math.max(Math.abs(r.rhs), ...r.coeffs.map((c, j) => Math.abs(c * masses[j])), 1e-300);
    worst = Math.max(worst, Math.abs(lhs - r.rhs) / scale);
  }
  return worst;
}

describe('WP1 reference cases (independent arithmetic)', () => {
  it('HDI + BDO, NCO:OH = 1, 10 g total', () => {
    const f = newFormulation('a', 'isocyanate_polyol');
    const rid = f.reactions[0].id;
    f.lines = [newLine(chem('hdi')), newLine(chem('bdo'))];
    f.constraints = [C.batch('total', 10), C.stoich(rid, 'A', 1)];
    const r = calculate(f);
    expect(r.solve.status).toBe('solved');
    const mH = (10 * M('C8H12N2O2')) / (M('C8H12N2O2') + M('C4H10O2'));
    expect(rel(r.solve.masses![0], mH)).toBeLessThan(1e-3); // atomic-weight table tolerance
  });

  it('DGEBA 10 g fixed, IPDA at N-H:epoxide = 0.9 (and purity 95 %)', () => {
    for (const purity of [undefined, 95]) {
      const f = newFormulation('b', 'epoxy_amine');
      const rid = f.reactions[0].id;
      f.lines = [newLine(chem('dgeba')), newLine(chem('ipda', purity ? { purity } : {}))];
      f.constraints = [C.fixedMass(f.lines[0].id, 10), C.ratio(C.side(rid, 'B'), 'eq', C.side(rid, 'A'), 'eq', 0.9)];
      const r = calculate(f);
      expect(r.solve.status).toBe('solved');
      const eqEp = (10 * 2) / M('C21H24O4');
      const ref = (0.9 * eqEp * M('C10H22N2')) / 4 / ((purity ?? 100) / 100);
      expect(rel(r.solve.masses![1], ref)).toBeLessThan(1e-3);
    }
  });

  it('wt% and phr with a solvent', () => {
    const f = newFormulation('c', 'none');
    const a = newLine(chem('dgeba'), 'reactive');
    const b = newLine(chem('ipda'), 'reactive');
    f.lines = [a, b];
    f.constraints = [C.batch('total', 50), C.wtPercent(b.id, 'total', 20)];
    const r = calculate(f);
    expect(r.solve.masses).toEqual([expect.closeTo(40, 9), expect.closeTo(10, 9)]);
  });
});

describe('WP1 adversarial: "solved" must never violate a constraint', () => {
  it('conflicting fixed amounts at many scales', () => {
    const out: string[] = [];
    for (const scale of [1e-9, 1e-7, 1e-6, 1e-3, 1, 1e3, 1e6, 1e9]) {
      for (const d of [1e-12, 1e-10, 1e-9, 1e-8, 1e-6, 1e-4, 1e-2]) {
        const f = newFormulation('d', 'none');
        const a = newLine(chem('dgeba'));
        f.lines = [a];
        f.constraints = [C.fixedMass(a.id, scale), C.value(C.line(a.id), 'mass', scale * (1 + d))];
        const s = solveFormulation(f);
        if (s.status === 'solved') out.push(`scale ${scale} g, relative conflict ${d}: solved, residual ${maxRelResidual(f, s.masses!).toExponential(2)}`);
      }
    }
    console.log('ACCEPTED CONFLICTS (fixed vs fixed):\n' + out.join('\n'));
  });

  it('small conflicting entry inside a large batch (absolute tolerance from the largest row)', () => {
    const out: string[] = [];
    for (const batch of [10, 1e3, 1e6]) {
      for (const d of [1e-9, 1e-7, 1e-5, 1e-3, 1e-2]) {
        const f = newFormulation('e', 'none');
        const a = newLine(chem('dgeba'));
        const cat = newLine(chem('ipda'));
        f.lines = [a, cat];
        // catalyst fixed by moles AND by mass, inconsistent by relative d
        const mCat = 0.05;
        f.constraints = [C.batch('total', batch), C.fixedMass(cat.id, mCat), C.value(C.line(cat.id), 'moles', (mCat * (1 + d)) / M('C10H22N2'))];
        const s = solveFormulation(f);
        if (s.status === 'solved') out.push(`batch ${batch} g, 50 mg entry, relative conflict ${d}: SOLVED, residual ${maxRelResidual(f, s.masses!).toExponential(2)}`);
        else out.push(`batch ${batch} g, relative conflict ${d}: ${s.status}`);
      }
    }
    console.log(out.join('\n'));
  });

  it('random constraint sets: residual of every solved formulation', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    let solved = 0, worst = 0, worstDesc = '';
    const counts: Record<string, number> = {};
    for (let t = 0; t < 3000; t++) {
      const f = newFormulation('r', 'epoxy_amine');
      const rid = f.reactions[0].id;
      const ids = ['dgeba', 'ipda', 'dgeba', 'ipda'].slice(0, 2 + Math.floor(rnd() * 3));
      f.lines = ids.map((id) => newLine(chem(id, rnd() < 0.3 ? { purity: 80 + 20 * rnd() } : {})));
      const L = f.lines;
      const pick = () => L[Math.floor(rnd() * L.length)].id;
      const k = L.length + Math.floor(rnd() * 3) - 1;
      for (let i = 0; i < k; i++) {
        const v = 10 ** (rnd() * 8 - 4);
        const kind = Math.floor(rnd() * 6);
        f.constraints.push(
          kind === 0 ? C.batch('total', v) :
          kind === 1 ? C.fixedMass(pick(), v) :
          kind === 2 ? C.wtPercent(pick(), 'total', 100 * rnd()) :
          kind === 3 ? C.stoich(rid, 'B', 0.5 + rnd()) :
          kind === 4 ? C.molarRatio(pick(), pick(), 1, 0.1 + 3 * rnd()) :
          C.ratio(C.line(pick()), 'mass', C.line(pick()), 'mass', 0.01 + 5 * rnd()),
        );
      }
      const s = solveFormulation(f);
      counts[s.status] = (counts[s.status] ?? 0) + 1;
      if (s.status !== 'solved') continue;
      solved++;
      const r = maxRelResidual(f, s.masses!);
      if (r > worst) { worst = r; worstDesc = JSON.stringify(f.constraints.map((c) => [c.type, c.value])); }
      // independent sanity: masses finite and non-negative
      expect(s.masses!.every((m) => Number.isFinite(m) && m >= 0)).toBe(true);
    }
    console.log(`random sets: ${JSON.stringify(counts)}; solved ${solved}; worst relative residual ${worst.toExponential(2)} ${worstDesc}`);
  });

  it('near-parallel ratio constraints (conditioning)', () => {
    const out: string[] = [];
    for (const eps of [1e-3, 1e-6, 1e-8, 1e-9, 1e-10, 1e-11, 1e-13]) {
      const f = newFormulation('n', 'none');
      const a = newLine(chem('dgeba'));
      const b = newLine(chem('ipda'));
      const c = newLine(chem('hdi'));
      f.lines = [a, b, c];
      f.constraints = [
        C.batch('total', 10),
        C.ratio(C.line(a.id), 'mass', C.line(b.id), 'mass', 2),
        C.ratio(C.lines([a.id, c.id]), 'mass', C.line(b.id), 'mass', 2 * (1 + eps)),
      ];
      const s = solveFormulation(f);
      out.push(`eps ${eps}: ${s.status}${s.masses ? ' masses ' + s.masses.map((m) => m.toPrecision(6)).join(', ') + ' residual ' + maxRelResidual(f, s.masses).toExponential(2) : ''}`);
    }
    console.log(out.join('\n'));
  });

  it('edge values: zero, 100 %, >100 %, negative, NaN, Infinity', () => {
    const out: string[] = [];
    const cases: [string, (f: Formulation, a: string, b: string) => void][] = [
      ['wt% 0', (f, a, b) => f.constraints.push(C.batch('total', 10), C.wtPercent(b, 'total', 0))],
      ['wt% 100 with 2 lines', (f, a, b) => f.constraints.push(C.batch('total', 10), C.wtPercent(b, 'total', 100))],
      ['wt% 101', (f, a, b) => f.constraints.push(C.batch('total', 10), C.wtPercent(b, 'total', 101))],
      ['two wt% summing to 120', (f, a, b) => f.constraints.push(C.batch('total', 10), C.wtPercent(a, 'total', 60), C.wtPercent(b, 'total', 60))],
      ['negative batch', (f, a, b) => f.constraints.push(C.batch('total', -10), C.wtPercent(b, 'total', 10))],
      ['NaN batch', (f, a, b) => f.constraints.push(C.batch('total', NaN), C.wtPercent(b, 'total', 10))],
      ['Infinity batch', (f, a, b) => f.constraints.push(C.batch('total', Infinity), C.wtPercent(b, 'total', 10))],
      ['batch 0', (f, a, b) => f.constraints.push(C.batch('total', 0), C.wtPercent(b, 'total', 10))],
      ['mass ratio 0 (a:b = 0)', (f, a, b) => f.constraints.push(C.batch('total', 10), C.ratio(C.line(a), 'mass', C.line(b), 'mass', 0))],
      ['purity 0', (f, a, b) => { f.lines[1].chemical.purity = 0; f.constraints.push(C.batch('total', 10), C.molarRatio(b, a, 1, 1)); }],
      ['purity 150', (f, a, b) => { f.lines[1].chemical.purity = 150; f.constraints.push(C.batch('total', 10), C.molarRatio(b, a, 1, 1)); }],
    ];
    for (const [name, build] of cases) {
      const f = newFormulation('z', 'none');
      const a = newLine(chem('dgeba'));
      const b = newLine(chem('ipda'));
      f.lines = [a, b];
      build(f, a.id, b.id);
      const s = solveFormulation(f);
      out.push(`${name}: ${s.status}${s.masses ? ' [' + s.masses.map((m) => +m.toPrecision(6)).join(', ') + ']' : ''} ${s.diagnostics.filter((d) => d.severity !== 'info').map((d) => d.code).join(',')}`);
    }
    console.log(out.join('\n'));
  });
});
