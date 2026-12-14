/** INDEPENDENT AUDIT — WP1 phr / resin basis semantics. */
import { it } from 'vitest';
import { C, calculate, newFormulation, newLine } from '../src/engine';
import { builtinLibrary } from '../src/engine/library';
const lib = builtinLibrary();
const chem = (id: string) => structuredClone(lib.find((c) => c.id === 'builtin_' + id)!);
it('phr basis', () => {
  console.log('ids', lib.map((c) => c.id.replace('builtin_', '')).join(','));
  const add = lib.find((c) => c.kind !== 'small_molecule' || /silica|filler|tio|carbon/i.test(c.name)) ?? lib[0];
  const f = newFormulation('x', 'epoxy_amine');
  f.lines = [newLine(chem('dgeba')), newLine(chem('ipda')), newLine(structuredClone(add), 'additive')];
  f.constraints = [C.fixedMass(f.lines[0].id, 100), C.phr(f.lines[1].id, 24), C.phr(f.lines[2].id, 10)];
  const r = calculate(f);
  console.log('[WP1b] epoxy convention: DGEBA 100 g, IPDA 24 phr, additive 10 phr →', r.solve.status, r.solve.masses?.map((m) => m.toFixed(3)),
    'expected per-hundred-epoxy convention: [100, 24, 10]');
  console.log('[WP1b] diags', r.solve.diagnostics.map((d) => d.code + ': ' + d.message).join(' | '));
  f.resinLineIds = [f.lines[0].id];
  const r2 = calculate(f);
  console.log('[WP1b] with resinLineIds=[DGEBA] →', r2.solve.status, r2.solve.masses?.map((m) => m.toFixed(3)));
});
