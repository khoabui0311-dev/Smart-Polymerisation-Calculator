import { describe, expect, it } from 'vitest';
import { C, calculate, newFormulation, newLine, type Constraint, type Formulation } from '../src/engine';
import { builtinLibrary } from '../src/engine/library';
import { add, chem, form } from './helpers';

/**
 * R2-1 (issue #3): an amount that the constraints force to exactly zero came back from the elimination as
 * ~1e-14 g and failed its own (roundoff-sized) residual check, so a consistent recipe was "contradictory".
 * Expected masses are derived here from the balance equations, never from the solver.
 */
const lib = builtinLibrary();
const builtin = (id: string) => structuredClone(lib.find((c) => c.id === 'builtin_' + id)!);
const permutations = <T,>(xs: T[]): T[][] => (xs.length < 2 ? [xs] : xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])));
const BATCH = 64.82503838373297;
const RATIO = 1.2292793228984833;
const SCALES = [1e-6, 1e-3, 1, 7, 1e4, 1e6];
const errors = (f: Formulation) => calculate(f).solve.diagnostics.filter((d) => d.severity === 'error');

type Kind = 'self-ratio' | 'explicit zero' | 'zero ratio';
function audited(kind: Kind, scale: number): Formulation {
  const f = newFormulation('R2-1', 'epoxy_amine');
  f.lines = ['dgeba', 'ipda', 'dgeba'].map((id) => newLine(builtin(id)));
  const [L0, L1, L2] = f.lines.map((l) => l.id);
  f.constraints = [
    C.batch('total', BATCH * scale),
    C.ratio(C.line(L1), 'moles', C.line(L2), 'moles', RATIO),
    kind === 'explicit zero' ? C.fixedMass(L0, 0) : kind === 'zero ratio' ? C.ratio(C.line(L0), 'mass', C.line(L2), 'mass', 0) : C.ratio(C.line(L0), 'mass', C.line(L0), 'mass', 1.6290454363822937),
  ];
  return f;
}

describe('R2-1: an amount forced to zero does not make a consistent recipe contradictory', () => {
  for (const kind of ['self-ratio', 'explicit zero', 'zero ratio'] as Kind[])
    for (const scale of SCALES)
      it(`${kind}, batch × ${scale}: all 36 row/column orders give exactly 0 and the analytic masses`, () => {
        const f = audited(kind, scale);
        const [l0, l1, l2] = f.lines;
        // m0 = 0; m1 + m2 = B; (m1/M1)/(m2/M2) = r
        const w = (RATIO * l1.chemical.mw!) / l2.chemical.mw!;
        const m2 = (BATCH * scale) / (1 + w);
        const expected = new Map([[l0.id, 0], [l1.id, w * m2], [l2.id, m2]]);
        for (const lines of permutations(f.lines))
          for (const constraints of permutations(f.constraints)) {
            const r = calculate({ ...f, lines, constraints });
            expect(r.solve.status).toBe('solved');
            expect(r.evaluation).toBeDefined();
            lines.forEach((l, j) => {
              const m = r.solve.masses![j];
              const e = expected.get(l.id)!;
              if (e === 0) expect(m).toBe(0);
              else expect(Math.abs(m - e) / e).toBeLessThan(1e-12);
            });
            expect(r.solve.diagnostics.some((d) => d.code === 'zero-amount' && d.lineIds?.includes(l0.id))).toBe(true);
          }
      });

  it('follows a zero through a chain of ratios and a zero sum', () => {
    const f = form();
    const [a, b, c, d, e] = ['a', 'b', 'c', 'd', 'e'].map((n) => add(f, chem(n), 'additive'));
    // a = 0, b = 1.7 a, c + d = 0 with c = 0.3 b; e takes the batch
    const cs: Constraint[] = [
      C.batch('total', BATCH),
      C.fixedMass(a.id, 0),
      C.ratio(C.line(b.id), 'mass', C.line(a.id), 'mass', 1.7),
      C.ratio(C.line(c.id), 'mass', C.line(b.id), 'mass', 0.3),
      C.value({ type: 'lines', lineIds: [c.id, d.id] }, 'mass', 0),
    ];
    for (const constraints of permutations(cs)) {
      const s = calculate({ ...f, constraints }).solve;
      expect(s.status).toBe('solved');
      expect(s.masses!.slice(0, 4)).toEqual([0, 0, 0, 0]);
      expect(s.masses![4]).toBe(BATCH);
    }
    expect(e.id).toBeTruthy();
  });

  it('keeps a trace amount that shares a target with the zero, in a 333 kg batch', () => {
    const f = form();
    const [z, trace, x, y] = ['zero', 'trace', 'x', 'y'].map((n) => add(f, chem(n), 'additive'));
    const cs: Constraint[] = [
      C.batch('total', 1e6 / 3),
      C.ratio(C.line(x.id), 'mass', C.line(y.id), 'mass', RATIO),
      C.fixedMass(z.id, 0),
      C.value({ type: 'lines', lineIds: [z.id, trace.id] }, 'mass', 1e-3),
    ];
    for (const lines of permutations(f.lines))
      for (const constraints of permutations(cs)) {
        const s = calculate({ ...f, lines, constraints }).solve;
        expect(s.status).toBe('solved');
        const m = (id: string) => s.masses![lines.findIndex((l) => l.id === id)];
        expect(m(z.id)).toBe(0);
        expect(Math.abs(m(trace.id) / 1e-3 - 1)).toBeLessThan(1e-7);
      }
  });
});

describe('R2-1 controls: genuine contradictions, impossible and incomplete recipes keep their status', () => {
  for (const batch of [10, 1000, 1e6])
    for (const positive of [1e-9, 1e-6, 1e-3, 1])
      it(`0 g and ${positive} g for the same line in a ${batch} g batch is rejected in every order`, () => {
        const f = form();
        const a = add(f, chem('a'), 'additive');
        add(f, chem('b'), 'additive');
        for (const lines of permutations(f.lines))
          for (const constraints of permutations([C.batch('total', batch), C.fixedMass(a.id, 0), C.fixedMass(a.id, positive)])) {
            const r = calculate({ ...f, lines, constraints });
            expect(r.solve.status).toBe('contradictory');
            expect(r.solve.masses).toBeUndefined();
            expect(r.evaluation).toBeUndefined();
          }
      });

  it('a positive trace inside a sum that must be zero is rejected', () => {
    for (const positive of [1e-9, 1e-6, 1e-3]) {
      const f = form();
      const [a, b] = ['a', 'b', 'c'].map((n) => add(f, chem(n), 'additive'));
      for (const constraints of permutations([C.batch('total', 1000), C.fixedMass(a.id, positive), C.value({ type: 'lines', lineIds: [a.id, b.id] }, 'mass', 0)])) {
        const s = calculate({ ...f, constraints }).solve;
        expect(['contradictory', 'impossible']).toContain(s.status);
      }
    }
  });

  it('a zero line does not hide a 1 % conflict elsewhere', () => {
    const f = form();
    const [z, a] = ['z', 'a', 'b'].map((n) => add(f, chem(n), 'additive'));
    for (const constraints of permutations([C.batch('total', 1e6), C.fixedMass(z.id, 0), C.fixedMass(a.id, 0.05), C.fixedMass(a.id, 0.0505)]))
      expect(calculate({ ...f, constraints }).solve.status).toBe('contradictory');
  });

  it('tiny positive ratios and amounts are published, never rounded to zero', () => {
    for (const k of [1e-12, 1e-11, 1e-9, 1e-6]) {
      const f = form();
      const [a, b, z] = ['a', 'b', 'z'].map((n) => add(f, chem(n), 'additive'));
      f.constraints = [C.fixedMass(b.id, 10), C.ratio(C.line(a.id), 'mass', C.line(b.id), 'mass', k), C.fixedMass(z.id, 0)];
      const s = calculate(f).solve;
      expect(s.status).toBe('solved');
      expect(Math.abs(s.masses![0] / (10 * k) - 1)).toBeLessThan(1e-12);
      expect(s.masses!.slice(1)).toEqual([10, 0]);
    }
  });

  it('a zero amount does not complete an underdetermined recipe', () => {
    const f = form();
    const [z, a, b] = ['z', 'a', 'b'].map((n) => add(f, chem(n), 'additive'));
    for (const constraints of permutations([C.batch('total', 10), C.fixedMass(z.id, 0)])) {
      const s = calculate({ ...f, constraints }).solve;
      expect(s.status).toBe('underdetermined');
      expect(s.masses).toBeUndefined();
      expect(s.diagnostics.find((d) => d.code === 'underdetermined')!.lineIds).toEqual(expect.arrayContaining([a.id, b.id]));
    }
    // z + a = 0 pins both for nonnegative masses, but the linear system stays rank-deficient: no guess is published.
    const g = { ...f, constraints: [C.fixedMass(b.id, 5), C.value({ type: 'lines' as const, lineIds: [z.id, a.id] }, 'mass', 0)] };
    expect(calculate(g).solve.status).toBe('underdetermined');
  });

  it('negative solutions stay impossible, and ratios alone still need a batch size', () => {
    const f = form();
    const [z, a, b] = ['z', 'a', 'b'].map((n) => add(f, chem(n), 'additive'));
    f.constraints = [C.fixedMass(z.id, 0), C.fixedMass(a.id, 12), C.batch('total', 10)];
    expect(calculate(f).solve.status).toBe('impossible');
    f.constraints = [C.fixedMass(z.id, 0), C.ratio(C.line(a.id), 'mass', C.line(b.id), 'mass', 2), C.ratio(C.line(z.id), 'mass', C.line(b.id), 'mass', 0)];
    expect(calculate(f).solve.status).not.toBe('solved');
    f.constraints = [C.fixedMass(z.id, 0), C.fixedMass(a.id, 0), C.fixedMass(b.id, 0)];
    expect(errors(f).map((d) => d.code)).toContain('no-scale');
  });

  it('phr on a resin that is forced to zero has no meaning and is refused in every order', () => {
    const f = form();
    const [resin, filler, other] = ['resin', 'filler', 'other'].map((n) => add(f, chem(n), 'additive'));
    f.resinLineIds = [resin.id];
    for (const constraints of permutations([
      C.batch('total', BATCH),
      C.ratio(C.line(filler.id), 'mass', C.basis('resin'), 'mass', 10, 'phr'),
      C.ratio(C.line(resin.id), 'mass', C.line(other.id), 'mass', 0),
    ])) {
      const s = calculate({ ...f, constraints }).solve;
      expect(s.status).toBe('invalid');
      expect(s.diagnostics.map((d) => d.code)).toContain('zero-phr-reference');
    }
  });
});

describe('R2-1 with a redundant but consistent target (review 7985025051)', () => {
  /** Lines a, b, c in a physical mixture; `rows` are the targets for them. */
  const mixture = (rows: (a: string, b: string, c: string) => Constraint[], extra = 0) => {
    const f = form();
    const ids = ['a', 'b', 'c', ...Array.from({ length: extra }, (_, i) => `free ${i}`)].map((n) => add(f, chem(n), 'additive').id);
    f.constraints = rows(ids[0], ids[1], ids[2]);
    return f;
  };
  const statuses = (f: Formulation) => permutations(f.constraints).map((constraints) => calculate({ ...f, constraints }));
  const expectSolved = (f: Formulation, expected: number[]) => {
    for (const r of statuses(f)) {
      expect(r.solve.status).toBe('solved');
      expect(r.evaluation).toBeDefined();
      expect(r.solve.degreesOfFreedom.independent).toBe(3);
      expect(r.solve.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
      expect(r.solve.diagnostics.some((d) => d.code === 'redundant')).toBe(true);
      expect(r.solve.masses![0]).toBe(0);
      expected.forEach((e, j) => expect(Math.abs(r.solve.masses![j] - e)).toBeLessThanOrEqual(1e-12 * Math.max(...expected)));
    }
  };

  it('100 g, 33.3 wt% and 66.7 wt%, 0 g: solved in all 24 target orders', () => {
    expectSolved(mixture((a, b, c) => [C.batch('total', 100), C.wtPercent(b, 'total', 33.3), C.wtPercent(c, 'total', 66.7), C.fixedMass(a, 0)]), [0, 33.3, 66.7]);
  });
  it('0.3 g, 0.1 g and 0.2 g, 0 g: solved in all 24 target orders', () => {
    expectSolved(mixture((a, b, c) => [C.batch('total', 0.3), C.fixedMass(b, 0.1), C.fixedMass(c, 0.2), C.fixedMass(a, 0)]), [0, 0.1, 0.2]);
  });

  // 297 splits of 1, 10 and 25 g into two amounts with two decimals.
  const splits = [1, 10, 25].flatMap((total) => Array.from({ length: 99 }, (_, i) => {
    const b = Math.round(total * (i + 1)) / 100;
    return { total, b, c: Math.round((total - b) * 100) / 100 };
  }));
  it('297 two-decimal splits plus a 0 g line: none refused in any order', () => {
    expect(splits).toHaveLength(297);
    for (const { total, b: mb, c: mc } of splits)
      expectSolved(mixture((a, b, c) => [C.batch('total', total), C.fixedMass(b, mb), C.fixedMass(c, mc), C.fixedMass(a, 0)]), [0, mb, mc]);
  });

  it('a real 1 ppm mismatch in the same recipes is refused in every order', () => {
    for (const { total, b: mb, c: mc } of splits.filter((_, i) => i % 9 === 0))
      for (const off of [1 + 1e-6, 1 - 1e-6])
        for (const r of statuses(mixture((a, b, c) => [C.batch('total', total * off), C.fixedMass(b, mb), C.fixedMass(c, mc), C.fixedMass(a, 0)]))) {
          expect(r.solve.status).toBe('contradictory');
          expect(r.solve.masses).toBeUndefined();
          expect(r.evaluation).toBeUndefined();
          expect(r.solve.diagnostics.some((d) => d.severity === 'error')).toBe(true);
        }
  });
  it('a positive trace instead of the zero line is refused when the others already fill the batch', () => {
    for (const trace of [1e-6, 1e-3])
      for (const r of statuses(mixture((a, b, c) => [C.batch('total', 0.3), C.fixedMass(b, 0.1), C.fixedMass(c, 0.2), C.fixedMass(a, trace)]))) expect(r.solve.status).toBe('contradictory');
    // and is published exactly when it belongs to the batch
    for (const r of statuses(mixture((a, b) => [C.batch('total', 0.3), C.fixedMass(b, 0.1), C.fixedMass(a, 1e-6)]))) expect(r.solve.masses![0]).toBeCloseTo(1e-6, 14);
  });
  it('0 g against a positive amount of the same line stays contradictory beside a redundant target', () => {
    for (const trace of [1e-15, 1e-9, 1e-3])
      for (const r of statuses(mixture((a, b, c) => [C.batch('total', 0.3), C.fixedMass(b, 0.1), C.fixedMass(c, 0.2), C.fixedMass(a, 0), C.fixedMass(a, trace)]))) expect(r.solve.status).toBe('contradictory');
  });
  it('an undetermined further line keeps the recipe underdetermined in every order, not contradictory', () => {
    const f = mixture((a, b, c) => [C.value(C.lines([a, b, c]), 'mass', 0.3), C.fixedMass(b, 0.1), C.fixedMass(c, 0.2), C.fixedMass(a, 0)], 1);
    for (const r of statuses(f)) {
      expect(r.solve.status).toBe('underdetermined');
      expect(r.solve.masses).toBeUndefined();
      expect(r.solve.degreesOfFreedom.independent).toBe(3);
    }
  });
});
