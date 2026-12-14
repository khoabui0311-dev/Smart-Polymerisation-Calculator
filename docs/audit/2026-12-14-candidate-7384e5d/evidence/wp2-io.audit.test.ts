import { it } from 'vitest';
import { chemicalsToRows, chemicalsFromRows, CHEM_CSV_COLUMNS, parseCSV } from '../src/io/chemicalsCsv';
import { toCSV } from '../src/io/export';
import { BUILTIN_GROUPS } from '../src/engine/groups';
import { C, calculate, newFormulation, newLine } from '../src/engine';
import { builtinLibrary } from '../src/engine/library';
const lib = builtinLibrary();
const b = (id: string) => structuredClone(lib.find((c) => c.id === 'builtin_' + id)!);
it('CSV round trip fidelity', () => {
  const src: any = { ...b('dgeba'), id: 'x1', name: 'Resin, "special" grade; A', gradeId: 'g1', lot: 'L7', supplier: 'S', purity: 90, solidsContent: 80, mn: undefined,
    groups: [{ group: 'epoxide', count: 2, ew: 190, ewBasis: 'active', countKind: 'measured' }], degreeOfFunctionalization: 95, volatile: false, vocExempt: true, kind: 'oligomer', notes: 'n', ahew: undefined };
  const rows = chemicalsToRows([src]);
  const csv = toCSV(rows as any);
  const back: any = chemicalsFromRows(parseCSV(csv), new Set(BUILTIN_GROUPS.map((g) => g.id)));
  const c2 = back.chemicals[0];
  const keys = ['name', 'gradeId', 'lot', 'purity', 'solidsContent', 'degreeOfFunctionalization', 'volatile', 'vocExempt', 'kind', 'notes'];
  for (const k of keys) console.log(`IO|${k}|${JSON.stringify(src[k])}|${JSON.stringify(c2?.[k])}`);
  console.log(`IO|groups|${JSON.stringify(src.groups)}|${JSON.stringify(c2?.groups)}|skipped=${JSON.stringify(back.skipped)}`);
  const mass = (chem: any) => { const f = newFormulation('x', 'epoxy_amine'); f.lines = [newLine(chem), newLine(b('ipda'))]; f.constraints = [C.fixedMass(f.lines[0].id, 10), C.stoich(f.reactions[0].id, 'B', 1)]; return calculate(f).solve.masses?.[1]; };
  console.log(`IO|IPDA for 10 g resin: original=${mass(structuredClone(src))?.toFixed(4)} afterCSV=${mass(structuredClone(c2))?.toFixed(4)}`);
  console.log('IO|columns', CHEM_CSV_COLUMNS.join(','));
});
