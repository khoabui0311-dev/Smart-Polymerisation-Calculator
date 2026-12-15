/** Requalification probe (new): degenerate satisfied constraint with all terms zero. */
import { it } from 'vitest';
import { C, newFormulation, newLine, solveFormulation } from '../src/engine';
import { builtinLibrary } from '../src/engine/library';
const lib = builtinLibrary(); const chem = (id: string) => structuredClone(lib.find((c) => c.id === 'builtin_' + id)!);
it('self ratio and zero-amount ratios', () => {
  const run = (name: string, build: (a: string, b: string) => any[]) => { const f = newFormulation('x', 'none'); f.lines = [newLine(chem('dgeba')), newLine(chem('ipda'))]; f.constraints = build(f.lines[0].id, f.lines[1].id); const s: any = solveFormulation(f); console.log(`RQ|${name}|${s.status}|${s.masses?.map((m: number) => m.toFixed(4))}|${s.diagnostics.filter((d: any) => d.severity !== 'info').map((d: any) => d.code).join(',')}`); };
  run('self ratio a:a=1.6 + batch 10', (a) => [C.batch('total', 10), C.ratio(C.line(a), 'mass', C.line(a), 'mass', 1.6)]);
  run('wt% a = 0 + batch 10', (a) => [C.batch('total', 10), C.wtPercent(a, 'total', 0)]);
  run('fixed a = 0 + fixed b = 5', (a, b) => [C.fixedMass(a, 0), C.fixedMass(b, 5)]);
  run('ratio a:b = 0 + batch 10', (a, b) => [C.batch('total', 10), C.ratio(C.line(a), 'mass', C.line(b), 'mass', 0)]);
});
