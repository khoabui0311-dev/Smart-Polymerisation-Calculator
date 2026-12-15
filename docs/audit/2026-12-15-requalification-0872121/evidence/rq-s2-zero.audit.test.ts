/** Requalification probe (new): consistent formulations in which a target forces one ingredient to zero. */
import { it } from 'vitest';
import { C, newFormulation, newLine, solveFormulation } from '../src/engine';
import { builtinLibrary } from '../src/engine/library';
const lib = builtinLibrary(); const chem = (id: string) => structuredClone(lib.find((c) => c.id === 'builtin_' + id)!);
it('zero-forcing targets in multi-line formulations', () => {
  const tally: Record<string, Record<string, number>> = {};
  let seed = 11; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  for (let t = 0; t < 400; t++) {
    for (const kind of ['wt0', 'ratio0', 'self']) {
      const f = newFormulation('z', 'epoxy_amine'); const rid = f.reactions[0].id;
      f.lines = [newLine(chem('dgeba')), newLine(chem('ipda')), newLine(chem('fumed_silica'), 'filler')];
      const [a, b, c] = f.lines.map((l) => l.id);
      const batch = 10 ** (rnd() * 6 - 2);
      f.constraints = [C.batch('total', batch), C.stoich(rid, 'B', 0.5 + rnd()),
        kind === 'wt0' ? C.wtPercent(c, 'total', 0) : kind === 'ratio0' ? C.ratio(C.line(c), 'mass', C.line(a), 'mass', 0) : C.ratio(C.line(c), 'mass', C.line(c), 'mass', 0.5 + 2 * rnd())];
      const s: any = solveFormulation(f);
      (tally[kind] ??= {})[s.status] = ((tally[kind] ??= {})[s.status] ?? 0) + 1;
    }
  }
  console.log('RQZ', JSON.stringify(tally));
});
