/** INDEPENDENT AUDIT — WP6 multi-stage/IPN ledger, residual groups, byproducts, living polymerization, copolymer drift. */
import { it } from 'vitest';
import { C, calculate, newFormulation, newLine, newReactionSystem } from '../src/engine';
import { builtinLibrary } from '../src/engine/library';
import { skeistDrift, meyerLowryConversion } from '../src/engine/network';
const AW: Record<string, number> = { C: 12.011, H: 1.008, N: 14.007, O: 15.999, S: 32.06 };
const M = (f: string) => [...f.matchAll(/([A-Z][a-z]?)(\d*)/g)].reduce((s, [, el, n]) => s + AW[el] * (n ? +n : 1), 0);
const lib = builtinLibrary(); const b = (id: string) => structuredClone(lib.find((c) => c.id === 'builtin_' + id)!);
const log = (...a: unknown[]) => console.log('[WP6]', ...a);
const items = (r: any) => Object.fromEntries(r.reactions.flatMap((x: any) => x.sections.flatMap((s: any) => s.items.map((i: any) => [x.name + ':' + i.key, i.value ?? i.text]))));
it('dual cure: thiol–Michael then radical homopolymerization of the residual acrylate', () => {
  const f: any = newFormulation('dual', 'thiol_michael');
  const r2 = newReactionSystem('radical', 'radical', 2); f.reactions.push(r2);
  const tmpta = b('tmpta'), petmp = b('petmp');
  f.lines = [newLine(tmpta), newLine(petmp)];
  f.lines.forEach((l: any) => (l.reactionIds = [f.reactions[0].id, r2.id]));
  f.lines[1].reactionIds = [f.reactions[0].id];
  f.reactions[0].conversion = 1; r2.conversion = 0.5;
  f.constraints = [C.fixedMass(f.lines[0].id, 10), C.stoich(f.reactions[0].id, 'B', 0.5)]; // thiol : acrylate = 0.5
  const r: any = calculate(f);
  const E = (10 / tmpta.mw!) * 3; // mol acrylate
  const T = 0.5 * E;
  log('status', r.solve.status, 'masses', r.solve.masses?.map((m: number) => m.toFixed(4)), 'PETMP exact', (T / 4 * petmp.mw!).toFixed(4));
  log('ledger rows', JSON.stringify(r.ledger.rows.map((x: any) => [x.group, +x.initial.toFixed(6), +x.remainingFraction.toFixed(6)])), 'notes', r.ledger.notes);
  log('expected: acrylate initial', E.toFixed(6), 'remaining fraction', ((E - T) * 0.5 / E).toFixed(6), '| thiol remaining 0');
});
it('generated-group reuse is withheld, not guessed', () => {
  const f: any = newFormulation('reuse', 'epoxy_thiol');
  const r2 = newReactionSystem('isocyanate_polyol', 'NCO+OH', 2); f.reactions.push(r2);
  f.lines = [newLine(b('dgeba')), newLine(b('petmp')), newLine(b('hdi'))];
  f.lines[0].reactionIds = [f.reactions[0].id]; f.lines[1].reactionIds = [f.reactions[0].id]; f.lines[2].reactionIds = [r2.id];
  f.reactions[0].conversion = 1; r2.conversion = 0.5;
  f.constraints = [C.fixedMass(f.lines[0].id, 10), C.stoich(f.reactions[0].id, 'B', 1), C.fixedMass(f.lines[2].id, 2)];
  const r: any = calculate(f);
  log('stage-2 warnings:', JSON.stringify(r.reactions[1].warnings), 'items:', JSON.stringify(r.reactions[1].sections.flatMap((s: any) => s.items.map((i: any) => i.key + '=' + (i.value ?? i.text))).slice(0, 14)));
  log('epoxy–thiol then NCO consuming generated OH:', r.solve.status, '| ledger notes:', r.ledger?.notes, '| stage-2 items:', JSON.stringify(Object.entries(items(r)).filter(([k]) => k.startsWith('NCO')).slice(0, 4)));
});
it('condensation byproduct conservation in the ledger', () => {
  const f: any = newFormulation('pe', 'polyesterification');
  f.lines = [newLine(b('adipic')), newLine(b('glycerol'))];
  f.reactions[0].conversion = 0.6;
  f.constraints = [C.fixedMass(f.lines[0].id, 14.614), C.stoich(f.reactions[0].id, 'B', 1)];
  const r: any = calculate(f);
  const acid = 2 * 14.614 / M('C6H10O4');
  log('byproducts', JSON.stringify(r.ledger.byproducts), 'expected water mol', (0.6 * acid).toFixed(6), 'g', (0.6 * acid * 18.015).toFixed(5));
  log('FS gel (r=1, A2+B3) pc engine', items(r)[f.reactions[0].name + ':pAc'], 'exact', (1 / Math.sqrt(2)).toFixed(6));
});
it('living polymerization (RAFT) and ROP target DP/Mn', () => {
  const f: any = newFormulation('raft', 'raft');
  const mma = { ...b('mma') }, cpdb = b('cpdb');
  f.lines = [newLine(mma), newLine(cpdb, 'control_agent')];
  f.reactions[0].conversion = 0.8;
  f.constraints = [C.fixedMass(f.lines[0].id, 10), C.fixedMass(f.lines[1].id, 0.1)];
  const r: any = calculate(f); const it = items(r);
  const nM = 10 / mma.mw!, nC = 0.1 / cpdb.mw!;
  log('RAFT M:CTA', it[f.reactions[0].name + ':MtoC'], 'exact', (nM / nC).toFixed(4), '| DP', it[f.reactions[0].name + ':DP'], 'exact', (0.8 * nM / nC).toFixed(4), '| Mn', it[f.reactions[0].name + ':Mn'], 'exact', (cpdb.mw! + 0.8 * 10 / nC).toFixed(2));
  const g: any = newFormulation('rop', 'rop');
  g.lines = [newLine(b('cl')), newLine(b('bnoh'), 'control_agent')];
  g.reactions[0].conversion = 0.9;
  g.constraints = [C.fixedMass(g.lines[0].id, 11.414), C.fixedMass(g.lines[1].id, 0.10814)];
  const q: any = calculate(g); const iq = items(q);
  log('ROP CL/BnOH DP', iq[g.reactions[0].name + ':DP'], 'exact', (0.9 * (11.414 / b('cl').mw!) / (0.10814 / b('bnoh').mw!)).toFixed(4), '| Mn', iq[g.reactions[0].name + ':Mn'], 'exact', (b('bnoh').mw! + 0.9 * 11.414 / (0.10814 / b('bnoh').mw!)).toFixed(2), '| status', q.solve.status);
});
it('Skeist integration vs Meyer–Lowry closed form', () => {
  for (const [f10, r1, r2, X] of [[0.5, 0.5, 2, 0.6], [0.3, 0.46, 0.52, 0.8], [0.7, 2.2, 0.3, 0.9]] as const) {
    const d = skeistDrift(f10, r1, r2, X);
    const Xml = meyerLowryConversion(f10, d.f1, r1, r2);
    log(`f10=${f10} r1=${r1} r2=${r2} X=${X}: Skeist f1=${d.f1.toFixed(6)} → Meyer–Lowry X(f1)=${Xml.toFixed(6)} (should equal ${X})`);
  }
});
it('shared population in two simultaneous reactions (same stage)', () => {
  const f: any = newFormulation('shared', 'thiol_michael');
  const r2 = newReactionSystem('radical', 'radical', 1); f.reactions.push(r2);
  f.lines = [newLine(b('tmpta')), newLine(b('petmp'))];
  f.lines[0].reactionIds = [f.reactions[0].id, r2.id]; f.lines[1].reactionIds = [f.reactions[0].id];
  f.reactions[0].conversion = 1; r2.conversion = 0.9;
  f.constraints = [C.fixedMass(f.lines[0].id, 10), C.stoich(f.reactions[0].id, 'B', 0.5)];
  const r: any = calculate(f);
  const it = items(r);
  log('shared acrylate: ledger notes', JSON.stringify(r.ledger.notes), '| r1 warnings', JSON.stringify(r.reactions[0].warnings), '| r2 warnings', JSON.stringify(r.reactions[1].warnings));
  log('per-reaction residuals', JSON.stringify(Object.entries(it).filter(([k]) => /res/.test(k))));
});
