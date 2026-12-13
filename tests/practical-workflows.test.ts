/**
 * Practical laboratory workflows (release candidate): each case is set up the way a user would
 * in the workspace (targets → solver) and checked against hand-derived amounts.
 */
import { C, calculate } from '../src/engine';
import { generateSeries } from '../src/engine/series';
import { add, addReaction, chem, close, form } from './helpers';

type Secs = { items: { key: string; value?: number }[] }[] | undefined;
const item = (secs: Secs, key: string) => secs?.flatMap((s) => s.items).find((i) => i.key === key);

const mTA = 386.4; // TMP tris(acetoacetate), 3 AcAc
const mMX = 136.19; // MXDA, 2 NH₂
const mTR = 146.24; // TREN, 3 NH₂

function vu() {
  const f = form('vinylogous_urethane');
  const a = add(f, chem('TMP-AcAc', { mw: mTA, groups: [{ group: 'acetoacetate', count: 3 }] }));
  const m = add(f, chem('MXDA', { mw: mMX, groups: [{ group: 'amine_primary', count: 2 }] }));
  const t = add(f, chem('TREN', { mw: mTR, groups: [{ group: 'amine_primary', count: 3 }, { group: 'amine_tertiary', count: 1 }] }));
  const rx = f.reactions[0].id;
  return { f, a, m, t, rx };
}

describe('Monomer substitution', () => {
  it('20 mol% of the diamine replaced by TREN at constant NH₂ : AcAc = 1.05', () => {
    const { f, a, m, t, rx } = vu();
    f.constraints.push(C.fixedMass(a.id, 3.864), C.stoich(rx, 'B', 1.05), C.molPercentOf(t.id, [m.id, t.id], 20));
    const r = calculate(f);
    expect(r.solve.status).toBe('solved');
    // 0.01 mol triacetoacetate = 0.03 eq → 0.0315 eq NH₂ = 2·n_M + 3·n_T with n_T = 0.25·n_M
    const nM = 0.0315 / (2 + 0.75);
    close(r.solve.masses![1], nM * mMX);
    close(r.solve.masses![2], 0.25 * nM * mTR);
    close(r.evaluation!.reactions[rx].ratio, 1.05);
  });
});

describe('Crosslinker-content screening', () => {
  it('TREN 0 → 40 mol% of amines: every sample keeps the ratio, crosslinker content rises monotonically', () => {
    const { f, a, m, t, rx } = vu();
    const sub = C.molPercentOf(t.id, [m.id, t.id], 10);
    f.constraints.push(C.batch('reactive', 5), C.stoich(rx, 'B', 1.05), sub);
    const members = generateSeries(f, sub.id, [0, 10, 20, 30, 40]);
    let prev = -1;
    for (const [k, mem] of members.entries()) {
      const r = calculate(mem.formulation);
      expect(r.solve.status).toBe('solved');
      close(r.evaluation!.totals.reactive, 5);
      close(r.evaluation!.reactions[mem.formulation.reactions[0].id].ratio, 1.05);
      const nM = r.evaluation!.lines[1].moles!;
      const nT = r.evaluation!.lines[2].moles!;
      close(nT / (nM + nT), [0, 0.1, 0.2, 0.3, 0.4][k], 1e-9);
      const tren = r.evaluation!.lines[2].wtPercentTotal;
      expect(tren).toBeGreaterThan(prev);
      prev = tren;
    }
    void a;
  });
});

describe('Catalyst loading', () => {
  it('DBU at 1 mol% per epoxide group, independent of batch size', () => {
    const f = form('epoxy_amine');
    const d = add(f, chem('DGEBA', { mw: 340.42, groups: [{ group: 'epoxide', count: 2 }] }));
    add(f, chem('IPDA', { mw: 170.3, groups: [{ group: 'amine_primary', count: 2 }] }));
    const cat = add(f, chem('DBU', { mw: 152.24, category: 'catalyst' }), 'catalyst');
    f.constraints.push(C.fixedMass(d.id, 34.042), C.stoich(f.reactions[0].id, 'B', 1), C.ratio(C.line(cat.id), 'moles', C.group('epoxide'), 'eq', 1, 'percent', { ownerLineId: cat.id }));
    const r = calculate(f);
    close(r.solve.masses![2], 0.01 * 0.2 * 152.24, 1e-9); // 0.2 eq epoxide
  });
});

describe('Photobase and photoacid generator loading', () => {
  it('PBG at 2 mol% per thiol releases at most n·(base per molecule); actual yield only if stated', () => {
    const f = form('thiol_michael');
    add(f, chem('TMPTA', { mw: 296.32, groups: [{ group: 'acrylate', count: 3 }] }));
    const sh = add(f, chem('PETMP', { mw: 488.64, groups: [{ group: 'thiol', count: 4 }] }));
    const pbg = add(f, chem('PBG', { mw: 500, category: 'photoinitiator', latent: { releasedSpecies: 'TBD', perMolecule: 1 } }), 'catalyst');
    f.constraints.push(C.fixedMass(sh.id, 4.8864), C.stoich(f.reactions[0].id, 'B', 1), C.ratio(C.line(pbg.id), 'moles', C.group('thiol'), 'eq', 2, 'percent', { ownerLineId: pbg.id }));
    let r = calculate(f);
    close(r.solve.masses![2], 0.02 * 0.04 * 500, 1e-9); // 0.04 eq SH
    const all = r.composition!.flatMap((s) => s.items);
    const lat = all.find((i) => i.key === `lat_${pbg.id}`)!;
    close(lat.value, 0.8, 1e-9); // 0.8 mmol, maximum
    expect((lat as { label: string }).label).toMatch(/maximum/);
    f.reactions[0].activationYield = { [pbg.id]: 0.6 };
    r = calculate(f);
    close(r.composition!.flatMap((s) => s.items).find((i) => i.key === `lat_${pbg.id}`)!.value, 0.48, 1e-9);
  });
  it('PAG for cationic epoxy cure: loading as wt% of reactive; no network prediction claimed for a catalog mechanism', () => {
    const f = form('ionic');
    const ep = add(f, chem('ECC', { mw: 252.31, groups: [{ group: 'epoxide', count: 2 }] }));
    const pag = add(f, chem('PAG', { mw: 600, category: 'photoinitiator', latent: { releasedSpecies: 'H⁺ (superacid)', perMolecule: 1 } }), 'catalyst');
    f.constraints.push(C.fixedMass(ep.id, 10), C.wtPercent(pag.id, 'total', 2));
    const r = calculate(f);
    close(r.solve.masses![1], (2 / 98) * 10, 1e-9);
    expect(r.reactions![0].warnings.join(' ')).toMatch(/No numerical predictions/);
  });
});

describe('Multistage reactions', () => {
  it('stage 1 thiol–Michael with excess acrylate, stage 2 radical cure of the same acrylate: one line, two subsystems', () => {
    const f = form('thiol_michael');
    const r1 = f.reactions[0];
    const r2 = addReaction(f, 'radical', 'Stage 2', 2);
    const acr = add(f, chem('TMPTA', { mw: 296.32, groups: [{ group: 'acrylate', count: 3 }] }));
    const sh = add(f, chem('PETMP', { mw: 488.64, groups: [{ group: 'thiol', count: 4 }] }));
    acr.reactionIds = [r1.id, r2.id];
    sh.reactionIds = [r1.id];
    f.constraints.push(C.fixedMass(acr.id, 2.9632), C.stoich(r1.id, 'B', 0.7));
    const r = calculate(f);
    close(r.solve.masses![1], (0.7 * 0.03 / 4) * 488.64, 1e-9);
    // both subsystems see the full acrylate population; the ledger carries the 30 % excess to stage 2
    close(r.evaluation!.reactions[r2.id].eqPoly, 0.03, 1e-9);
    const row = r.ledger!.rows.find((x) => x.group === 'acrylate')!;
    expect(row).toBeDefined();
  });
});

describe('IPN and semi-IPN', () => {
  it('IPN: two independent networks in a 70 : 30 mass ratio, each at its own stoichiometry', () => {
    const f = form('epoxy_amine');
    const n1 = f.reactions[0];
    const n2 = addReaction(f, 'thiol_michael', 'Network 2');
    const e = add(f, chem('DGEBA', { mw: 340.42, groups: [{ group: 'epoxide', count: 2 }] }));
    const i = add(f, chem('IPDA', { mw: 170.3, groups: [{ group: 'amine_primary', count: 2 }] }));
    const a = add(f, chem('TMPTA', { mw: 296.32, groups: [{ group: 'acrylate', count: 3 }] }));
    const s = add(f, chem('PETMP', { mw: 488.64, groups: [{ group: 'thiol', count: 4 }] }));
    e.reactionIds = i.reactionIds = [n1.id];
    a.reactionIds = s.reactionIds = [n2.id];
    f.constraints.push(C.batch('reactive', 10), C.stoich(n1.id, 'B', 1), C.stoich(n2.id, 'B', 1), C.ratio(C.reaction(n1.id), 'mass', C.reaction(n2.id), 'mass', 70 / 30));
    const r = calculate(f);
    expect(r.solve.status).toBe('solved');
    const m = r.solve.masses!;
    close(m[0] + m[1], 7, 1e-9);
    close(m[2] + m[3], 3, 1e-9);
    // network 1: n_D·2 = n_I·4 ; network 2: n_A·3 = n_S·4
    close((m[0] / 340.42) * 2, (m[1] / 170.3) * 4, 1e-9);
    close((m[2] / 296.32) * 3, (m[3] / 488.64) * 4, 1e-9);
  });
  it('semi-IPN: a linear polymer (role polymer) at 30 wt% of solids does not enter the network stoichiometry', () => {
    const f = form('epoxy_amine');
    const e = add(f, chem('DGEBA', { mw: 340.42, groups: [{ group: 'epoxide', count: 2 }] }));
    add(f, chem('IPDA', { mw: 170.3, groups: [{ group: 'amine_primary', count: 2 }] }));
    const p = add(f, chem('PMMA', { kind: 'polymer', category: 'polymer', mn: 50000 }), 'polymer');
    f.constraints.push(C.fixedMass(e.id, 10), C.stoich(f.reactions[0].id, 'B', 1), C.wtPercent(p.id, 'solids', 30));
    const r = calculate(f);
    const mI = (10 / 340.42) * 2 * (170.3 / 4);
    close(r.solve.masses![1], mI, 1e-9);
    close(r.solve.masses![2], (0.3 / 0.7) * (10 + mI), 1e-9);
    close(r.evaluation!.totals.reactive, 10 + mI, 1e-9);
  });
});

describe('Polymer dispersions and stock solutions', () => {
  it('a 40 % solids dispersion and a binder target of 5 g dry polymer', () => {
    const f = form();
    const d = add(f, chem('Acrylic dispersion', { kind: 'mixture', category: 'polymer', solidsContent: 40, carrierName: 'water' }), 'polymer');
    const w = add(f, chem('Water', { mw: 18.015, category: 'solvent', volatile: true }), 'solvent');
    f.constraints.push(C.value(C.line(d.id), 'solidsMass', 5, { ownerLineId: d.id }), C.batch('total', 20));
    const r = calculate(f);
    close(r.solve.masses![0], 12.5, 1e-9);
    close(r.solve.masses![1], 7.5, 1e-9);
    close(r.evaluation!.totals.solids, 5, 1e-9);
    close(r.evaluation!.totals.solvent, 15, 1e-9);
    void w;
  });
  it('a catalyst dosed as 10 wt% stock: dispensed solution mass from the active moles; solvent counted as solvent', () => {
    const f = form('epoxy_amine');
    const e = add(f, chem('DGEBA', { mw: 340.42, groups: [{ group: 'epoxide', count: 2 }] }));
    add(f, chem('IPDA', { mw: 170.3, groups: [{ group: 'amine_primary', count: 2 }] }));
    const cat = add(f, chem('DBU', { mw: 152.24, category: 'catalyst' }), 'catalyst');
    cat.stock = { basis: 'wt_percent', value: 10, solventName: 'acetone' };
    f.constraints.push(C.fixedMass(e.id, 34.042), C.stoich(f.reactions[0].id, 'B', 1), C.value(C.line(cat.id), 'moles', 0.002, { ownerLineId: cat.id }));
    const r = calculate(f);
    close(r.solve.masses![2], (0.002 * 152.24) / 0.1, 1e-9);
    close(r.evaluation!.totals.solvent, 0.9 * r.solve.masses![2], 1e-9);
  });
  it('a mol/L stock needs the solution density; with it, mass = n / c · ρ', () => {
    const f = form();
    const s = add(f, chem('TBD', { mw: 139.2, category: 'catalyst' }), 'catalyst');
    s.stock = { basis: 'mol_per_L', value: 0.5, solutionDensity: 0.95, solventName: 'THF' };
    f.constraints.push(C.value(C.line(s.id), 'moles', 0.001, { ownerLineId: s.id }));
    const r = calculate(f);
    close(r.solve.masses![0], (0.001 / 0.5) * 1000 * 0.95, 1e-9); // 2 mL × 0.95 g/mL
    delete s.stock.solutionDensity;
    expect(calculate(f).solve.status).not.toBe('solved');
  });
});

describe('Rubber compounding (phr)', () => {
  it('NR 70 / SBR 30 = 100 phr, N330 50, ZnO 5, stearic acid 2, sulfur 1.75, CBS 1 → 200 g batch', () => {
    const f = form();
    const nr = add(f, chem('NR', { kind: 'polymer', category: 'polymer' }), 'polymer');
    const sbr = add(f, chem('SBR', { kind: 'polymer', category: 'polymer' }), 'polymer');
    const parts = { cb: 50, zno: 5, sa: 2, s: 1.75, cbs: 1 };
    const lines = Object.entries(parts).map(([k]) => add(f, chem(k, { category: 'additive' }), k === 'cb' ? 'filler' : 'additive'));
    f.constraints.push(C.batch('total', 200), C.ratio(C.line(nr.id), 'mass', C.basis('resin'), 'mass', 70, 'percent', { ownerLineId: nr.id }));
    Object.values(parts).forEach((v, k) => f.constraints.push(C.phr(lines[k].id, v)));
    const r = calculate(f);
    expect(r.solve.status).toBe('solved');
    const totalPhr = 100 + 50 + 5 + 2 + 1.75 + 1;
    const rubber = (200 * 100) / totalPhr;
    close(r.solve.masses![0], 0.7 * rubber, 1e-9);
    close(r.solve.masses![1], 0.3 * rubber, 1e-9);
    close(r.solve.masses![2], 0.5 * rubber, 1e-9);
    void sbr;
    expect(item(r.composition, 'resin')!.value).toBeCloseTo(rubber, 9);
  });
});
