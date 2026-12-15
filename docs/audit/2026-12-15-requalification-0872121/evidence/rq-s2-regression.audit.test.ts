/** REQUALIFICATION — new Low finding R2-1: deterministic minimal reproduction (case t=290 of the wp1 random generator).
 *  A degenerate self-ratio (DGEBA:DGEBA = 1.629 by mass) forces that line to zero; the remaining system is consistent.
 *  7384e5d: solved [0, 24.68, 40.14]; 0872121: contradictory (constraint-residual on the zero-forced row). */
import { it } from 'vitest';
import { newFormulation, newLine, solveFormulation } from '../src/engine';
import { builtinLibrary } from '../src/engine/library';
const lib = builtinLibrary();
const chem = (id: string) => structuredClone(lib.find((c) => c.id === 'builtin_' + id)!);
it('R2-1 zero-forced line with roundoff residue', () => {
  const f = newFormulation('r', 'epoxy_amine');
  f.lines = ['dgeba', 'ipda', 'dgeba'].map((id) => newLine(chem(id)));
  const [L0, L1, L2] = f.lines.map((l) => l.id);
  f.constraints.push(
    { id: 'c1', type: 'value', target: { type: 'basis', basis: 'total' }, quantity: 'mass', value: 64.82503838373297, displayUnit: 'g' } as any,
    { id: 'c2', type: 'ratio', num: { type: 'line', lineId: L1 }, numQuantity: 'moles', den: { type: 'line', lineId: L2 }, denQuantity: 'moles', value: 1.2292793228984833, scale: 'ratio', ownerLineId: L1, pair: [1, 0.8134847640991211] } as any,
    { id: 'c3', type: 'ratio', num: { type: 'line', lineId: L0 }, numQuantity: 'mass', den: { type: 'line', lineId: L0 }, denQuantity: 'mass', value: 1.6290454363822937, scale: 'ratio' } as any,
  );
  const s: any = solveFormulation(f);
  console.log('R2-1|status=' + s.status + '|masses=' + JSON.stringify(s.masses) + '|errors=' + JSON.stringify(s.diagnostics.filter((d: any) => d.severity === 'error').map((d: any) => d.code)));
  // Independent check: m0 = 0; m1 + m2 = 64.825; (m1/MW_IPDA)/(m2/MW_DGEBA) = 1.22928
  const mwI = f.lines[1].chemical.mw!, mwD = f.lines[2].chemical.mw!;
  const r = 1.2292793228984833 * mwI / mwD; const m2 = 64.82503838373297 / (1 + r); console.log('R2-1|reference=' + JSON.stringify([0, 64.82503838373297 - m2, m2]));
});
