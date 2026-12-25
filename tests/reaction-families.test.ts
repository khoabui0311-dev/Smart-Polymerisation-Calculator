/**
 * Family-specific reference cases for step-growth and living models that share the generic
 * engine (release-candidate validation). Each expected value is derived by hand in this file
 * from the stated molar masses and the reaction's own site counting — never from engine output.
 * Derivations are summarised in VALIDATION_REPORT.md §3b.
 */
import { C, calculate, getReactionModel } from '../src/engine';
import { add, chem, close, form } from './helpers';
import { assumptions } from '../src/ui/friendly';

type Secs = { items: { key: string; value?: number; text?: string }[] }[] | undefined;
const item = (secs: Secs, key: string) => secs?.flatMap((s) => s.items).find((i) => i.key === key);
const W = 18.015; // water

describe('Epoxy–anhydride (alternating): 1 anhydride per epoxide', () => {
  const mD = 340.42; // DGEBA, 2 epoxide
  const mA = 168.19; // MHHPA, 1 anhydride
  const build = (ratio: number) => {
    const f = form('epoxy_anhydride');
    add(f, chem('DGEBA', { mw: mD, groups: [{ group: 'epoxide', count: 2 }] }));
    add(f, chem('MHHPA', { mw: mA, groups: [{ group: 'anhydride', count: 1 }] }));
    add(f, chem('1-MI', { mw: 82.1, category: 'catalyst' }), 'catalyst');
    // phr of accelerator is conventionally per 100 parts of epoxy resin: state the phr basis explicitly
    f.resinLineIds = [f.lines[0].id];
    f.constraints.push(C.fixedMass(f.lines[0].id, 100), C.stoich(f.reactions[0].id, 'B', ratio), C.phr(f.lines[2].id, 1));
    return f;
  };
  it('A/E = 0.90 gives the anhydride phr of the textbook formula phr = r · AEW/EEW · 100', () => {
    const r = calculate(build(0.9));
    expect(r.solve.status).toBe('solved');
    const eew = mD / 2;
    close(r.solve.masses![1], 0.9 * (mA / eew) * 100);
    close(r.solve.masses![2], 1); // 1 phr of 100 g resin
    const t = r.evaluation!.reactions[Object.keys(r.evaluation!.reactions)[0]];
    close(t.ratio, 0.9);
    expect(t.limiting).toBe('B');
  });
  it('blocks unconfirmed reactive phr; an explicitly selected combined reference still has its stated meaning', () => {
    const f = build(0.9);
    f.resinLineIds = undefined;
    const blocked = calculate(f);
    expect(blocked.solve.status).not.toBe('solved');
    expect(blocked.diagnostics.some(d=>d.code==='phr-basis-unconfirmed')).toBe(true);
    f.resinLineIds = [f.lines[0].id,f.lines[1].id];
    const r = calculate(f);
    expect(r.solve.status).toBe('solved');
    close(r.solve.masses![2], (100 + r.solve.masses![1]) / 100);
  });
  it('no condensation byproduct; one ester per anhydride reacted; mass conserved', () => {
    const f = build(1);
    const r = calculate(f);
    const ra = r.reactions![0];
    expect(item(ra.sections, 'full_bp')).toBeUndefined();
    expect(r.evaluation!.totals.retained).toBeCloseTo(r.evaluation!.totals.solids, 9);
    // ester linkages per g = eq anhydride / mass of reacting components
    const nA = r.solve.masses![1] / mA;
    close(item(ra.sections, 'full_prod_ester')!.value, (nA * 1000) / (r.solve.masses![0] + r.solve.masses![1]), 1e-9);
  });
  it('withholds gel point and network predictions (the A–B statistics would wrongly predict no gelation)', () => {
    const ra = calculate(build(1)).reactions![0];
    for (const k of ['fsGel', 'carGel', 'pAc', 'pBc', 'full_Xn', 'full_Mn', 'full_nu']) expect(item(ra.sections, k)).toBeUndefined();
    expect((item(ra.sections, 'network') as { note?: string }).note).toMatch(/bridges two epoxide/);
    expect(getReactionModel({ modelId: 'epoxy_anhydride' }).limitations.join(' ')).toMatch(/do not apply/);
  });
});

describe('Polyesterification', () => {
  it('adipic acid + 1,4-butanediol 1:1, p = 0.98: Xn = 50, water and Mn from the mass balance', () => {
    const mAA = 146.14;
    const mBDO = 90.12;
    const f = form('polyesterification');
    add(f, chem('AA', { mw: mAA, groups: [{ group: 'carboxylic_acid', count: 2 }] }));
    add(f, chem('BDO', { mw: mBDO, groups: [{ group: 'hydroxyl', count: 2 }] }));
    f.constraints.push(C.batch('total', 50), C.stoich(f.reactions[0].id, 'B', 1));
    f.reactions[0].conversion = 0.98;
    const r = calculate(f);
    const n = 50 / (mAA + mBDO);
    close(r.solve.masses![0], n * mAA);
    const ra = r.reactions![0];
    const bonds = 0.98 * 2 * n;
    close(item(ra.sections, 'p_bp')!.value, bonds * W);
    close(item(ra.sections, 'p_Xn')!.value, 50, 1e-9);
    close(item(ra.sections, 'p_Mn')!.value, (50 - bonds * W) / (2 * n - bonds), 1e-9);
  });
  it('cyclic anhydride counts as two acid sites releasing one water per anhydride (phthalic anhydride + glycerol)', () => {
    const mPA = 148.12;
    const mG = 92.09;
    const f = form('polyesterification');
    add(f, chem('PA', { mw: mPA, groups: [{ group: 'anhydride', count: 1 }] }));
    add(f, chem('Glycerol', { mw: mG, groups: [{ group: 'hydroxyl', count: 3 }] }));
    f.constraints.push(C.fixedMass(f.lines[0].id, 14.812), C.stoich(f.reactions[0].id, 'B', 1));
    const r = calculate(f);
    // 0.1 mol PA = 0.2 eq acid → 0.2 eq OH → 0.2/3 mol glycerol
    close(r.solve.masses![1], (0.2 / 3) * mG, 1e-9);
    const ra = r.reactions![0];
    close(item(ra.sections, 'full_bp')!.value, 0.1 * W, 1e-9); // 0.5 water per site × 0.2 sites
    // FS: f_acid = 2 (B = 1), f_OH = 3 (B = 2), r = 1 → p_c = 1/√2
    close(item(ra.sections, 'pAc')!.value, 1 / Math.SQRT2, 1e-9);
  });
});

describe('Polyamidation (nylon-6,6 salt)', () => {
  it('adipic acid + HMDA 1:1 per NH₂, p = 0.99: Xn = 100, Mn with water subtracted', () => {
    const mAA = 146.14;
    const mH = 116.21;
    const f = form('polyamidation');
    add(f, chem('AA', { mw: mAA, groups: [{ group: 'carboxylic_acid', count: 2 }] }));
    add(f, chem('HMDA', { mw: mH, groups: [{ group: 'amine_primary', count: 2 }] }));
    f.constraints.push(C.fixedMass(f.lines[0].id, 14.614), C.stoich(f.reactions[0].id, 'B', 1));
    f.reactions[0].conversion = 0.99;
    const r = calculate(f);
    close(r.solve.masses![1], 0.1 * mH, 1e-9); // one NH₂ reacts with one COOH (not 2 N–H)
    const ra = r.reactions![0];
    close(item(ra.sections, 'p_Xn')!.value, 100, 1e-9);
    const bonds = 0.99 * 0.2;
    close(item(ra.sections, 'p_Mn')!.value, (14.614 + 0.1 * mH - bonds * W) / (0.2 - bonds), 1e-9);
  });
});

describe('Thiol–ene and thiol–yne', () => {
  it('thiol–ene TMPMP + TAIC (allyl) at SH : ene = 1: masses and p_c = 1/√((f_SH−1)(f_ene−1)) = 0.5', () => {
    const mT = 398.55;
    const mTAIC = 249.27;
    const f = form('thiol_ene');
    add(f, chem('TAIC', { mw: mTAIC, groups: [{ group: 'allyl', count: 3 }] }));
    add(f, chem('TMPMP', { mw: mT, groups: [{ group: 'thiol', count: 3 }] }));
    f.constraints.push(C.batch('reactive', 10), C.stoich(f.reactions[0].id, 'B', 1));
    const r = calculate(f);
    const n = 10 / (mT + mTAIC); // equimolar (3 : 3)
    close(r.solve.masses![1], n * mT);
    close(item(r.reactions![0].sections, 'pAc')!.value, 0.5, 1e-9);
    expect(r.reactions![0].warnings.join(' ')).not.toMatch(/homopolymeri/);
  });
  it('thiol–ene with an acrylate warns that step-growth predictions are invalid (mixed mode)', () => {
    const f = form('thiol_ene');
    add(f, chem('TMPTA', { mw: 296.32, groups: [{ group: 'acrylate', count: 3 }] }));
    add(f, chem('TMPMP', { mw: 398.55, groups: [{ group: 'thiol', count: 3 }] }));
    f.constraints.push(C.batch('reactive', 10), C.stoich(f.reactions[0].id, 'B', 1));
    const r = calculate(f);
    expect(r.reactions![0].warnings.join(' ')).toMatch(/homopolymeri/i);
    // The warning reaches the always-visible assumptions line, ahead of ordinary assumptions.
    const a = assumptions(f, r);
    expect(a[0].warn).toBe(true);
    expect(a[0].text).toMatch(/homopolymeri/i);
  });
  it('thiol–yne: one alkyne consumes two thiols; 1,7-octadiyne + EDDET at SH : yne sites = 1, p_c = 1/√3', () => {
    const mY = 106.17;
    const mE = 182.3;
    const f = form('thiol_yne');
    add(f, chem('Octadiyne', { mw: mY, groups: [{ group: 'alkyne', count: 2 }] }));
    add(f, chem('EDDET', { mw: mE, groups: [{ group: 'thiol', count: 2 }] }));
    f.constraints.push(C.fixedMass(f.lines[0].id, 1.0617), C.stoich(f.reactions[0].id, 'B', 1));
    const r = calculate(f);
    // 0.01 mol diyne = 0.04 yne sites → 0.04 SH → 0.02 mol EDDET
    close(r.solve.masses![1], 0.02 * mE, 1e-9);
    // f_yne = 4 (B = 3), f_SH = 2 (B = 1)
    close(item(r.reactions![0].sections, 'pAc')!.value, 1 / Math.sqrt(3), 1e-9);
  });
});

describe('NIPU (cyclic carbonate + amine)', () => {
  it('bis(cyclic carbonate) + HMDA: one NH₂ per carbonate, no byproduct, one hydroxyurethane per bond', () => {
    const mCC = 302.3;
    const mH = 116.21;
    const f = form('nipu');
    add(f, chem('bisCC', { mw: mCC, groups: [{ group: 'cyclic_carbonate', count: 2 }] }));
    add(f, chem('HMDA', { mw: mH, groups: [{ group: 'amine_primary', count: 2 }] }));
    f.constraints.push(C.fixedMass(f.lines[0].id, 3.023), C.stoich(f.reactions[0].id, 'B', 1.1));
    const r = calculate(f);
    close(r.solve.masses![1], 0.011 * mH, 1e-9); // 0.02 eq carbonate × 1.1 / 2 NH₂ per HMDA
    const ra = r.reactions![0];
    expect(item(ra.sections, 'full_bp')).toBeUndefined();
    const mass = 3.023 + 0.011 * mH;
    close(item(ra.sections, 'full_prod_hydroxyurethane')!.value, (0.02 * 1000) / mass, 1e-9);
  });
});

describe('Hydrosilylation', () => {
  it('vinyl-PDMS (Mn 6000, f 2) + Si–H crosslinker (Mn 2000, 8 Si–H) at Si–H : vinyl = 1.5', () => {
    const f = form('hydrosilylation');
    add(f, chem('V-PDMS', { kind: 'polymer', category: 'polymer', mn: 6000, groups: [{ group: 'vinyl', count: 2 }] }));
    add(f, chem('PMHS', { kind: 'oligomer', category: 'crosslinker', mn: 2000, groups: [{ group: 'silane_h', count: 8 }] }));
    f.constraints.push(C.fixedMass(f.lines[0].id, 30), C.stoich(f.reactions[0].id, 'B', 1.5));
    const r = calculate(f);
    // 30 g / 6000 = 5 mmol → 10 mmol vinyl → 15 mmol Si–H → 1.875 mmol PMHS
    close(r.solve.masses![1], 1.875e-3 * 2000, 1e-9);
    const ra = r.reactions![0];
    // vinyl limiting; r = 1/1.5; f_vinyl = 2 (B = 1), f_SiH = 8 (B = 7): p_vinyl,c = 1/√(r·1·7)
    close(item(ra.sections, 'pAc')!.value, 1 / Math.sqrt((1 / 1.5) * 7), 1e-9);
    expect(r.evaluation!.reactions[f.reactions[0].id].limiting).toBe('A');
  });
});

describe('Ring-opening polymerization (initiated by alcohols)', () => {
  const mLA = 144.13;
  it('L-lactide : benzyl alcohol = 100 : 1, p = 0.9 → DP 90, Mn = M_BnOH + 90·M_LA', () => {
    const mI = 108.14;
    const f = form('rop');
    add(f, chem('L-LA', { mw: mLA, groups: [{ group: 'cyclic_ester', count: 1 }] }));
    add(f, chem('BnOH', { mw: mI, groups: [{ group: 'hydroxyl', count: 1 }] }), 'control_agent');
    add(f, chem('Sn(Oct)2', { mw: 405.12, category: 'catalyst' }), 'catalyst');
    f.constraints.push(C.fixedMass(f.lines[0].id, 14.413), C.molarRatio(f.lines[0].id, f.lines[1].id, 100, 1), C.molarRatio(f.lines[2].id, f.lines[1].id, 0.1, 1));
    f.reactions[0].conversion = 0.9;
    const r = calculate(f);
    expect(r.solve.status).toBe('solved');
    close(r.solve.masses![1], 0.001 * mI, 1e-9);
    const ra = r.reactions![0];
    close(item(ra.sections, 'MtoC')!.value, 100, 1e-9);
    close(item(ra.sections, 'CatToC')!.value, 0.1, 1e-9);
    close(item(ra.sections, 'MnFull')!.value, mI + 100 * mLA, 1e-9);
    close(item(ra.sections, 'DP')!.value, 90, 1e-9);
    close(item(ra.sections, 'Mn')!.value, mI + 90 * mLA, 1e-9);
    expect((item(ra.sections, 'D') as { note?: string })?.note).toMatch(/Not predicted/);
  });
  it('difunctional initiator (1,4-butanediol): DP per arm halves, Mn per molecule unchanged', () => {
    const mI = 90.12;
    const f = form('rop');
    add(f, chem('L-LA', { mw: mLA, groups: [{ group: 'cyclic_ester', count: 1 }] }));
    add(f, chem('BDO', { mw: mI, groups: [{ group: 'hydroxyl', count: 2 }] }), 'control_agent');
    f.constraints.push(C.fixedMass(f.lines[0].id, 14.413), C.molarRatio(f.lines[0].id, f.lines[1].id, 100, 1));
    f.reactions[0].conversion = 1;
    const ra = calculate(f).reactions![0];
    close(item(ra.sections, 'MtoC')!.value, 50, 1e-9);
    close(item(ra.sections, 'DP')!.value, 50, 1e-9);
    close(item(ra.sections, 'Mn')!.value, mI + 100 * mLA, 1e-9);
  });
  it('a multifunctional monomer invalidates the linear DP/Mn prediction (warning)', () => {
    const f = form('rop');
    add(f, chem('bis-lactone', { mw: 250, groups: [{ group: 'cyclic_ester', count: 2 }] }));
    add(f, chem('BnOH', { mw: 108.14, groups: [{ group: 'hydroxyl', count: 1 }] }), 'control_agent');
    f.constraints.push(C.fixedMass(f.lines[0].id, 1), C.molarRatio(f.lines[0].id, f.lines[1].id, 50, 1));
    expect(calculate(f).reactions![0].warnings.join(' ')).toMatch(/Multifunctional monomer/);
  });
});

describe('ROMP', () => {
  it('norbornene : initiator = 200 : 1 (one chain per initiator molecule)', () => {
    const mN = 94.15;
    const mG = 884.54;
    const f = form('romp');
    add(f, chem('NB', { mw: mN, groups: [{ group: 'cyclic_olefin', count: 1 }] }));
    add(f, chem('Ru initiator', { mw: mG }), 'control_agent');
    f.constraints.push(C.fixedMass(f.lines[0].id, 1.883), C.molarRatio(f.lines[0].id, f.lines[1].id, 200, 1));
    f.reactions[0].conversion = 0.5;
    const r = calculate(f);
    close(r.solve.masses![1], 1e-4 * mG, 1e-9);
    const ra = r.reactions![0];
    close(item(ra.sections, 'MtoC')!.value, 200, 1e-9);
    close(item(ra.sections, 'DP')!.value, 100, 1e-9);
    expect(r.diagnostics.some((d) => /one initiating\/controlling site per molecule assumed/.test(d.message))).toBe(true);
  });
  it('states that the initiator end groups are not the whole initiator molecule', () => {
    expect(getReactionModel({ modelId: 'romp' }).limitations.join(' ')).toMatch(/end group/i);
  });
});
