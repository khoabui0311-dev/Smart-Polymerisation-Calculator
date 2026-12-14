/** INDEPENDENT AUDIT — WP3 mass accounting (solvents, ionic liquids, gels, byproducts). */
import { it } from 'vitest';
import { C, calculate, newFormulation, newLine } from '../src/engine';
import { builtinLibrary } from '../src/engine/library';
const lib = builtinLibrary();
const b = (id: string) => structuredClone(lib.find((c) => c.id === 'builtin_' + id)!);
const IL = { ...b('bdo'), id: 'audit_IL', name: '[EMIM][TFSI]', abbreviation: 'IL', formula: undefined, mw: 391.31, groups: [], category: 'solvent' as any, density: 1.52, volatile: false };
const NaCl = { ...b('bdo'), id: 'audit_NaCl', name: 'NaCl porogen', abbreviation: 'NaCl', formula: undefined, mw: 58.44, groups: [], category: 'filler' as any, density: 2.16 };
const items = (r: any) => Object.fromEntries((r.composition ?? []).flatMap((s: any) => s.items).map((i: any) => [i.key, i.value !== undefined ? +(+i.value).toFixed(4) : i.text]));
const lab = (r: any) => Object.fromEntries((r.composition ?? []).flatMap((s: any) => s.items).map((i: any) => [i.key, i.label]));
function run(title: string, setup: (f: any) => void, model = 'none') {
  const f: any = newFormulation('x', model);
  setup(f);
  const r: any = calculate(f);
  const t = r.evaluation?.totals;
  console.log(`WP3|${title}|${r.solve.status}|masses=${r.solve.masses?.map((m: number) => m.toFixed(3))}|total=${t?.total?.toFixed(3)} reactive=${t?.reactive?.toFixed(3)} solids=${t?.solids?.toFixed(3)} solvent=${t?.solvent?.toFixed(3)} retLiq=${t?.retainedLiquid?.toFixed(3)} retained=${t?.retained?.toFixed(3)}|balance=${JSON.stringify(r.evaluation?.massBalance)}|items=${JSON.stringify(items(r))}|labels=${JSON.stringify(lab(r))}|diag=${r.solve.diagnostics.filter((d: any) => d.severity !== 'info').map((d: any) => d.code).join(',')}`);
}
it('WP3 reference formulations', () => {
  // 1. Ionogel: polymer 3 g + IL 7 g (role solvent, no fate) — IL is non-volatile.
  run('IL role=solvent, no fate', (f) => { f.lines = [newLine(b('pegda700'), 'reactive'), newLine(structuredClone(IL), 'solvent')]; f.constraints = [C.fixedMass(f.lines[0].id, 3), C.fixedMass(f.lines[1].id, 7)]; });
  run('IL role=solvent, fate retained_liquid', (f) => { f.lines = [newLine(b('pegda700'), 'reactive'), { ...newLine(structuredClone(IL), 'solvent'), processingFate: 'retained_liquid' }]; f.constraints = [C.fixedMass(f.lines[0].id, 3), C.fixedMass(f.lines[1].id, 7)]; });
  run('IL role=additive, no fate', (f) => { f.lines = [newLine(b('pegda700'), 'reactive'), newLine(structuredClone(IL), 'additive')]; f.constraints = [C.fixedMass(f.lines[0].id, 3), C.fixedMass(f.lines[1].id, 7)]; });
  // 2. Hydrogel: PEGDA 2 g + water 8 g retained, + acetone 5 g removed
  run('hydrogel water retained + acetone', (f) => { f.lines = [newLine(b('pegda700'), 'reactive'), { ...newLine(b('water'), 'solvent'), processingFate: 'retained_liquid' }, newLine(b('acetone'), 'solvent')]; f.constraints = [C.fixedMass(f.lines[0].id, 2), C.fixedMass(f.lines[1].id, 8), C.fixedMass(f.lines[2].id, 5)]; });
  // 3. Removed non-volatile (salt-leaching porogen)
  run('NaCl additive fate=removed', (f) => { f.lines = [newLine(b('pegda700'), 'reactive'), { ...newLine(structuredClone(NaCl), 'additive'), processingFate: 'removed' }]; f.constraints = [C.fixedMass(f.lines[0].id, 4), C.fixedMass(f.lines[1].id, 6)]; });
  // 4. Commercial dispersion: 50 % solids waterborne resin 10 g
  run('dispersion 50% solids', (f) => { f.lines = [newLine({ ...b('pegda700'), solidsContent: 50 }, 'reactive')]; f.constraints = [C.fixedMass(f.lines[0].id, 10)]; });
  // 5. Polyesterification glycerol + adipic acid, water removed at extent 0.8, plus toluene
  for (const [ext, fate] of [[1, 'removed'], [0.8, 'removed'], [undefined, 'removed'], [1, 'retained']] as const) {
    run(`polyester ext=${ext} fate=${fate}`, (f) => {
      f.lines = [newLine(b('adipic')), newLine(b('glycerol')), newLine(b('toluene'), 'solvent')];
      const rid = f.reactions[0].id;
      f.reactions[0].byproductExtent = ext; f.reactions[0].byproductFate = fate;
      f.constraints = [C.fixedMass(f.lines[0].id, 14.614), C.stoich(rid, 'B', 1), C.fixedMass(f.lines[2].id, 5)];
    }, 'polyesterification');
  }
});
