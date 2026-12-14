/** INDEPENDENT AUDIT — WP2 (chemical/material library). Not part of the product. */
import { describe, it, expect } from 'vitest';
import { C, calculate, newFormulation, newLine } from '../src/engine';
import { builtinLibrary } from '../src/engine/library';
import { industrial } from '../src/engine/groups';
const lib = builtinLibrary();
const chem = (id: string, patch: object = {}) => ({ ...structuredClone(lib.find((c) => c.id === 'builtin_' + id)!), ...patch });
const M_KOH = 39.0983 + 15.999 + 1.008, M_NCO = 14.007 + 12.011 + 15.999;
const log = (...a: unknown[]) => console.log('[WP2]', ...a);

function run(patchA: object, patchB: object = {}, ids = ['dgeba', 'ipda'], model = 'epoxy_amine') {
  const f = newFormulation('x', model);
  const rid = f.reactions[0].id;
  f.lines = [newLine(chem(ids[0], patchA)), newLine(chem(ids[1], patchB))];
  f.constraints = [C.fixedMass(f.lines[0].id, 10), C.stoich(rid, 'B', 1)];
  const r = calculate(f);
  return { status: r.solve.status, m: r.solve.masses?.map((x) => +x.toFixed(4)), diags: r.solve.diagnostics.filter((d) => d.severity !== 'info').map((d) => `${d.severity}:${d.code}`) };
}

describe('WP2', () => {
  it('industrial conversion constants vs exact molar masses', () => {
    log('56100 vs 1000*M(KOH)=', (1000 * M_KOH).toFixed(1), 'rel', ((56100 - 1000 * M_KOH) / (1000 * M_KOH)).toExponential(2));
    log('4202 vs 100*M(NCO)=', (100 * M_NCO).toFixed(1), 'rel', ((4202 - 100 * M_NCO) / (100 * M_NCO)).toExponential(2));
    expect(Math.abs(industrial.ewFromKohValue(56.1) - 1000)).toBeLessThan(1e-9);
    expect(Math.abs(industrial.ewFromNcoPercent(31.8) - 132.14)).toBeLessThan(0.01);
    for (const v of [0, -5, NaN]) log('ewFromKohValue(', v, ') =', industrial.ewFromKohValue(v), ' ewFromNcoPercent =', industrial.ewFromNcoPercent(v));
  });
  it('Mn preferred over Mw; inferred M; EW precedence', () => {
    const base = chem('dgeba');
    log('dgeba groups', JSON.stringify(base.groups), 'mw', base.mw, 'mn', base.mn);
    log('baseline', run({}));
    log('mn=500 (wrong Mw kept)', run({ mn: 500 }));
    log('EW 190 as-supplied', run({ groups: [{ group: 'epoxide', count: 2, ew: 190 }] }));
    log('EW 190 + purity 90 (as-supplied basis)', run({ groups: [{ group: 'epoxide', count: 2, ew: 190 }], purity: 90 }));
    log('EW 190 active basis + purity 90', run({ groups: [{ group: 'epoxide', count: 2, ew: 190, ewBasis: 'active' }], purity: 90 }));
    log('negative EW with count', run({ groups: [{ group: 'epoxide', count: 2, ew: -190 }] }));
    log('EW 0 with count', run({ groups: [{ group: 'epoxide', count: 2, ew: 0 }] }));
  });
  it('impossible physical properties', () => {
    for (const p of [{ purity: 150 }, { solidsContent: 150 }, { degreeOfFunctionalization: 150 }, { degreeOfFunctionalization: -20 }, { purity: -10 }, { mw: -5, mn: undefined }])
      log(JSON.stringify(p), run(p));
    log('amine count 0 NH2', run({}, { groups: [{ group: 'amine_primary', count: 0 }] }));
    log('IPDA AHEW 42.6 no groups', run({}, { ahew: 42.6, groups: [] }));
    log('IPDA AHEW 42.6 with groups', run({}, { ahew: 42.6 }));
    log('IPDA AHEW negative', run({}, { ahew: -42.6 }));
  });
  it('library sanity: formula Mw and functional counts of every built-in', () => {
    const bad: string[] = [];
    for (const c of lib) {
      if (!(c.mw === undefined || c.mw > 0)) bad.push(`${c.id} mw ${c.mw}`);
      for (const g of c.groups) if ((g.count !== undefined && !(g.count >= 0)) || (g.ew !== undefined && !(g.ew > 0))) bad.push(`${c.id} ${g.group}`);
    }
    log('library size', lib.length, 'bad entries', bad);
    const pick = ['dgeba', 'ipda', 'hdi', 'bdo', 'mdi', 'tdi', 'ipdi', 'dmpa', 'tmp', 'glycerol', 'deta', 'teta', 'eda', 'jeffamine_d230', 'peg', 'ppg', 'mhhpa'];
    for (const id of pick) { const c = lib.find((x) => x.id === 'builtin_' + id); if (c) log(id, c.formula, c.mw?.toFixed(2), c.mn, JSON.stringify(c.groups), c.ahew); }
  });
});
