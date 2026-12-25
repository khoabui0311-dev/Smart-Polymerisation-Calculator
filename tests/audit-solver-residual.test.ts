import { describe, it, expect } from 'vitest';
import { calculate, C } from '../src/engine';
import { add, chem, form } from './helpers';

describe('S-2: constraint consistency is local to the ingredient scale', () => {
  for (const batch of [10, 1000, 1000000]) {
    it(`rejects 1% conflicting mass and mole targets at ${batch} g, in either row/column order`, () => {
      const f = form();
      const a = add(f, chem('Trace additive', {mw:100}), 'additive');
      add(f, chem('Bulk', {mw:200}), 'additive');
      f.constraints = [C.batch('total', batch), C.fixedMass(a.id, 0.05), C.value(C.line(a.id),'moles',0.000505)];
      for (const rows of [f.constraints, [...f.constraints].reverse()]) {
        for (const lines of [f.lines, [...f.lines].reverse()]) {
          const s = calculate({...f, lines, constraints:rows}).solve;
          expect(s.status).not.toBe('solved');
          expect(s.diagnostics.some(d=>d.severity==='error')).toBe(true);
        }
      }
    });
    it(`accepts consistent independent and redundant targets at ${batch} g`, () => {
      const f = form();
      const a = add(f, chem('Trace additive', {mw:100}), 'additive');
      add(f, chem('Bulk', {mw:200}), 'additive');
      f.constraints = [C.batch('total',batch), C.fixedMass(a.id,0.05), C.value(C.line(a.id),'moles',0.0005)];
      const s = calculate(f).solve;
      expect(s.status).toBe('solved');
      expect(s.masses![0]).toBeCloseTo(0.05,9);
    });
  }
  for (const mass of [1e-9,1e-6,1e-3]) {
    it(`rejects 1% conflict at ${mass} g and preserves a valid tiny positive mass`, () => {
      const f = form();
      const a = add(f,chem('Trace', {mw:100}), 'additive');
      const fixed = C.fixedMass(a.id,mass);
      f.constraints = [fixed,C.fixedMass(a.id,mass*1.01)];
      expect(calculate(f).solve.status).not.toBe('solved');
      expect(calculate({...f,constraints:[...f.constraints].reverse()}).solve.status).not.toBe('solved');
      f.constraints = [fixed];
      const s=calculate(f).solve;
      expect(s.status).toBe('solved');
      expect(s.masses![0]).toBe(mass);
    });
  }
});
