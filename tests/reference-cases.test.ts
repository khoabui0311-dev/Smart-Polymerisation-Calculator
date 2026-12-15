/**
 * Scientific reference cases (mission §14 and scientific specification §16).
 * Every expected value is derived independently in this file from the stated molar masses and
 * textbook equations — never from engine output. See VALIDATION_REPORT.md for the derivations.
 */
import { C, calculate, analyzeMasses } from '../src/engine';
import { molarMassFromFormula } from '../src/engine/formula';
import { add, chem, close, form, addReaction } from './helpers';

const M = molarMassFromFormula;
const item = (secs: { items: { key: string; value?: number; text?: string }[] }[] | undefined, key: string) =>
  secs?.flatMap((s) => s.items).find((i) => i.key === key);

describe('Formula molar masses (IUPAC abridged atomic weights)', () => {
  it('computes common molar masses', () => {
    // hand sums: C 12.011, H 1.008, N 14.007, O 15.999, S 32.06
    close(M('C6H18N4'), 6 * 12.011 + 18 * 1.008 + 4 * 14.007, 1e-12); // TREN 146.238
    close(M('H2O'), 2 * 1.008 + 15.999, 1e-12);
    close(M('C21H24O4'), 21 * 12.011 + 24 * 1.008 + 4 * 15.999, 1e-12); // DGEBA 340.419
    close(M('CuBr'), 63.546 + 79.904, 1e-12);
    close(M('Ca(OH)2'), 40.078 + 2 * (15.999 + 1.008), 1e-12);
    close(M('CuSO4·5H2O'), 63.546 + 32.06 + 4 * 15.999 + 5 * (2 * 1.008 + 15.999), 1e-12);
  });
});

describe('Case 1 — simple mass-fraction formulation', () => {
  it('10 g with A 50 wt%, B 30 wt% gives 5 / 3 / 2 g', () => {
    const f = form();
    const a = add(f, chem('A'), 'additive');
    const b = add(f, chem('B'), 'additive');
    add(f, chem('C'), 'additive');
    f.constraints.push(C.batch('total', 10), C.wtPercent(a.id, 'total', 50), C.wtPercent(b.id, 'total', 30));
    const r = calculate(f);
    expect(r.solve.status).toBe('solved');
    close(r.solve.masses![0], 5);
    close(r.solve.masses![1], 3);
    close(r.solve.masses![2], 2);
    expect(r.evaluation!.massBalance.ok).toBe(true);
  });
});

describe('Case 2 / B — equimolar difunctional A–B (HDI + 1,4-butanediol)', () => {
  const mHDI = 168.2; // C8H12N2O2
  const mBDO = 90.12; // C4H10O2
  const build = () => {
    const f = form('isocyanate_polyol');
    const hdi = add(f, chem('HDI', { mw: mHDI, groups: [{ group: 'isocyanate', count: 2 }] }));
    const bdo = add(f, chem('BDO', { mw: mBDO, groups: [{ group: 'hydroxyl', count: 2 }] }));
    const rx = f.reactions[0].id;
    f.constraints.push(C.batch('total', 10), C.stoich(rx, 'A', 1));
    return { f, hdi, bdo, rx };
  };
  it('solves masses from n(M_HDI + M_BDO) = 10 g', () => {
    const { f } = build();
    const r = calculate(f);
    expect(r.solve.status).toBe('solved');
    const nn = 10 / (mHDI + mBDO);
    close(r.solve.masses![0], nn * mHDI);
    close(r.solve.masses![1], nn * mBDO);
  });
  it('Carothers: r = 1, p = 0.99 → Xn = 100; no gelation', () => {
    const { f } = build();
    f.reactions[0].conversion = 0.99;
    const r = calculate(f);
    const ra = r.reactions![0];
    close(item(ra.sections, 'p_Xn')!.value, 100, 1e-9);
    close(item(ra.sections, 'p_XnCar')!.value, 100, 1e-9);
    // Mn = (m0)/(N0 − bonds) ; m0 = 10 g, N0 = 2n, bonds = 0.99·2n
    const nn = 10 / (mHDI + mBDO);
    close(item(ra.sections, 'p_Mn')!.value, 10 / (2 * nn * 0.01), 1e-9);
    // Mw for A2+B2 stoichiometric with unequal masses: Flory Mw = (1+p)/(1−p)·M0 holds only
    // for equal masses; here check Macosko–Miller closed form computed by hand:
    // M̄A = mHDI, M̄B = mBDO, X = p(M̄B + pM̄A)/(1−p²), Y = p(M̄A + pM̄B)/(1−p²)
    const p = 0.99;
    const X = (p * (mBDO + p * mHDI)) / (1 - p * p);
    const Y = (p * (mHDI + p * mBDO)) / (1 - p * p);
    const wA = mHDI / (mHDI + mBDO);
    const wB = 1 - wA;
    close(item(ra.sections, 'p_Mw')!.value, wA * (mHDI + 2 * X) + wB * (mBDO + 2 * Y), 1e-9);
    expect(item(ra.sections, 'fsGel')!.text).toMatch(/No gelation/);
  });
});

describe('Case 3 — off-stoichiometric epoxy–amine (DGEBA + IPDA, N–H : epoxide = 0.9)', () => {
  const mD = 340.42; // C21H24O4
  const mI = 170.3; // C10H22N2
  it('masses and Flory–Stockmayer gel point', () => {
    const f = form('epoxy_amine');
    add(f, chem('DGEBA', { mw: mD, groups: [{ group: 'epoxide', count: 2 }] }));
    add(f, chem('IPDA', { mw: mI, groups: [{ group: 'amine_primary', count: 2 }] }));
    const rx = f.reactions[0].id;
    f.constraints.push(C.fixedMass(f.lines[0].id, 10), C.stoich(rx, 'B', 0.9));
    const r = calculate(f);
    expect(r.solve.status).toBe('solved');
    const eqEp = (10 / mD) * 2;
    const eqNH = 0.9 * eqEp;
    const mIPDA = (eqNH / 4) * mI; // 4 N–H per IPDA
    close(r.solve.masses![1], mIPDA);
    // Epoxide f=2 → B_A = 1; N–H f = 4 → B_B = 3; r = 0.9 (N–H limiting)
    const ra = r.reactions![0];
    close(item(ra.sections, 'pBc')!.value, 1 / Math.sqrt(0.9 * 1 * 3), 1e-12);
    close(item(ra.sections, 'pAc')!.value, 0.9 / Math.sqrt(0.9 * 1 * 3), 1e-12);
  });
  it('AHEW (as supplied) overrides nominal counting and purity is not applied twice', () => {
    const f = form('epoxy_amine');
    add(f, chem('DGEBA', { mw: mD, groups: [{ group: 'epoxide', count: 2, ew: 187 }] }));
    add(f, chem('Jeffamine D-230', { kind: 'oligomer', mn: 230, purity: 97, ahew: 60, groups: [{ group: 'amine_primary', count: 2 }] }));
    const rx = f.reactions[0].id;
    f.constraints.push(C.fixedMass(f.lines[0].id, 100), C.stoich(rx, 'B', 1));
    const r = calculate(f);
    // phr of amine = AHEW/EEW × 100 = 60/187 × 100
    close(r.solve.masses![1], (60 / 187) * 100);
  });
});

describe('Case 4 / spec §15 — thiol–acrylate inverse design', () => {
  const mEDDET = 182.3;
  const mTMPMP = 398.55;
  const mBDDA = 198.22;
  const mHDDA = 226.27;
  const mPI = 256.3;
  it('5 g reactive, SH/acrylate 1.03, dithiol:trithiol 6:1, BDDA 50 mol% of diacrylates, PI 1 wt% rel. reactive', () => {
    const f = form('thiol_michael');
    const d = add(f, chem('EDDET', { mw: mEDDET, groups: [{ group: 'thiol', count: 2 }] }));
    const t = add(f, chem('TMPMP', { mw: mTMPMP, groups: [{ group: 'thiol', count: 3 }] }));
    const b = add(f, chem('BDDA', { mw: mBDDA, groups: [{ group: 'acrylate', count: 2 }] }));
    const h = add(f, chem('HDDA', { mw: mHDDA, groups: [{ group: 'acrylate', count: 2 }] }));
    const pi = add(f, chem('DMPA', { mw: mPI, category: 'photoinitiator' }));
    const rx = f.reactions[0].id;
    f.constraints.push(
      C.batch('reactive', 5),
      C.stoich(rx, 'B', 1.03),
      C.molarRatio(d.id, t.id, 6, 1),
      C.molPercentOf(b.id, [b.id, h.id], 50),
      C.wtPercent(pi.id, 'reactive', 1),
    );
    const r = calculate(f);
    expect(r.solve.status).toBe('solved');
    // hand solution: n_t = x, n_d = 6x, SH = 15x, acrylate = 15x/1.03, n_BDDA = n_HDDA = 15x/(4·1.03)
    const nAcr = 15 / (4 * 1.03);
    const x = 5 / (6 * mEDDET + mTMPMP + nAcr * (mBDDA + mHDDA));
    const m = r.solve.masses!;
    close(m[0], 6 * x * mEDDET);
    close(m[1], x * mTMPMP);
    close(m[2], nAcr * x * mBDDA);
    close(m[3], nAcr * x * mHDDA);
    close(m[4], 0.05);
    close(r.evaluation!.totals.total, 5.05);
    // Gel: B_acrylate = 1, B_thiol = (6·2·1 + 1·3·2)/(6·2 + 3) = 1.2 ; r = 1/1.03 (acrylate limiting)
    const ra = r.reactions![0];
    close(item(ra.sections, 'pAc')!.value, 1 / Math.sqrt((1 / 1.03) * 1 * 1.2), 1e-12);
    close(item(ra.sections, 'BB')!.value, 1.2, 1e-12);
  });
  it('80 mol% substitution of one diacrylate by another', () => {
    const f = form('thiol_michael');
    const t = add(f, chem('TMPMP', { mw: mTMPMP, groups: [{ group: 'thiol', count: 3 }] }));
    const b = add(f, chem('BDDA', { mw: mBDDA, groups: [{ group: 'acrylate', count: 2 }] }));
    const h = add(f, chem('HDDA', { mw: mHDDA, groups: [{ group: 'acrylate', count: 2 }] }));
    const rx = f.reactions[0].id;
    f.constraints.push(C.fixedMass(t.id, 2), C.stoich(rx, 'B', 1), C.molPercentOf(h.id, [b.id, h.id], 80));
    const r = calculate(f);
    const sh = (2 / mTMPMP) * 3;
    const nDA = sh / 2;
    close(r.solve.masses![1], 0.2 * nDA * mBDDA);
    close(r.solve.masses![2], 0.8 * nDA * mHDDA);
  });
});

describe('Case 5 / A / D — vinylogous urethane with TREN (reaction-dependent functionality)', () => {
  const mBAA = 258.27; // 1,4-butanediol bis(acetoacetate) C12H18O6
  const mTREN = 146.24; // C6H18N4
  const tren = () => chem('TREN', { mw: mTREN, groups: [{ group: 'amine_primary', count: 3 }, { group: 'amine_tertiary', count: 1 }] });
  it('TREN: 6 N–H equivalents per mol (epoxy–amine) but 3 NH₂ per mol (VU); tertiary N never counted', () => {
    const fe = form('epoxy_amine');
    add(fe, tren());
    fe.constraints.push(C.value(C.line(fe.lines[0].id), 'moles', 1));
    const re = calculate(fe);
    close(re.solve.coefficients[0].rx[fe.reactions[0].id].fB, 6, 1e-12);
    const fv = form('vinylogous_urethane');
    add(fv, tren());
    fv.constraints.push(C.value(C.line(fv.lines[0].id), 'moles', 1));
    const rv = calculate(fv);
    close(rv.solve.coefficients[0].rx[fv.reactions[0].id].fB, 3, 1e-12);
  });
  it('10 mmol bis-AcAc + TREN at NH₂/AcAc = 1.05: 7 mmol TREN, 20 mmol (0.3603 g) water, 1 mmol residual NH₂', () => {
    const f = form('vinylogous_urethane');
    const a = add(f, chem('BDO-bisAcAc', { mw: mBAA, groups: [{ group: 'acetoacetate', count: 2 }] }));
    add(f, tren());
    const rx = f.reactions[0].id;
    f.constraints.push(C.value(C.line(a.id), 'moles', 0.01), C.stoich(rx, 'B', 1.05));
    const r = calculate(f);
    expect(r.solve.status).toBe('solved');
    close(r.evaluation!.lines[1].moles, 0.007, 1e-12);
    close(r.solve.masses![1], 0.007 * mTREN);
    const ra = r.reactions![0];
    // full conversion of limiting AcAc: water = 20 mmol × 18.015 g/mol
    close(item(ra.sections, 'full_bp')!.value, 0.02 * 18.015, 1e-12);
    expect(Math.abs(0.02 * 18.015 - 0.3603)).toBeLessThan(1e-4);
    // residual NH2 at full AcAc conversion: (21 − 20) mmol per g of reacting mass
    const mReact = 0.01 * mBAA + 0.007 * mTREN;
    close(item(ra.sections, 'full_resB')!.value, (0.001 / mReact) * 1000, 1e-9);
    // FS gel: B_AcAc = 1, B_TREN = 2, r = 20/21 → p_AcAc,c = 1/sqrt(40/21)
    close(item(ra.sections, 'pAc')!.value, Math.sqrt(21 / 40), 1e-12);
    // dynamic VU bonds at full conversion: 20 mmol per g of product (reacting mass − water)
    close(item(ra.sections, 'full_prod_vinylogous_urethane')!.value, (0.02 / (mReact - 0.3603)) * 1000, 1e-9);
  });
  it('retained dry mass basis with explicitly stated extent', () => {
    const f = form('vinylogous_urethane');
    const a = add(f, chem('BDO-bisAcAc', { mw: mBAA, groups: [{ group: 'acetoacetate', count: 2 }] }));
    add(f, tren());
    const rx = f.reactions[0];
    f.constraints.push(C.value(C.basis('retained'), 'mass', 5), C.stoich(rx.id, 'B', 1.05));
    let r = calculate(f);
    expect(r.solve.status).toBe('invalid'); // extent not stated → refuse rather than assume
    rx.byproductExtent = 1;
    r = calculate(f);
    expect(r.solve.status).toBe('solved');
    // retained = m_A + m_T − water ; m_T from ratio; water = 2·n_A·18.015
    const nA = 5 / (mBAA + (2 * 1.05 * mTREN) / 3 - 2 * 18.015);
    close(r.evaluation!.lines[0].moles, nA, 1e-9);
    void a;
  });
});

describe('Case 7 — catalyst stock solution', () => {
  it('DBU 0.1 mol/L (ρ 1.32 g/mL) at 1 mol% per SH: 2.000 mL, 2.640 g solution', () => {
    const f = form();
    const th = add(f, chem('EDDET', { mw: 182.3, groups: [{ group: 'thiol', count: 2 }] }), 'reactive');
    const dbu = add(f, chem('DBU', { mw: 152.24, category: 'catalyst' }), 'catalyst');
    dbu.stock = { basis: 'mol_per_L', value: 0.1, solutionDensity: 1.32, solventName: 'DCM' };
    f.constraints.push(C.fixedMass(th.id, 1.823), C.ratio(C.line(dbu.id), 'moles', C.group('thiol'), 'eq', 1, 'percent'));
    const r = calculate(f);
    expect(r.solve.status).toBe('solved');
    const nSH = (1.823 / 182.3) * 2;
    const nDBU = 0.01 * nSH;
    const vol = nDBU / 0.1 * 1000; // mL
    close(r.evaluation!.lines[1].volume, vol, 1e-9);
    close(r.solve.masses![1], vol * 1.32, 1e-9);
    close(r.evaluation!.lines[1].activeMass, nDBU * 152.24, 1e-9);
    close(r.evaluation!.lines[1].solventMass, vol * 1.32 - nDBU * 152.24, 1e-9);
  });
  it('Case E: 10 g of a 5 wt% dispersion supplies 0.5 g solids and 9.5 g liquid', () => {
    const f = form();
    add(f, chem('PEDOT:PSS dispersion', { kind: 'mixture', category: 'polymer', solidsContent: 5, carrierName: 'water' }), 'polymer');
    f.constraints.push(C.fixedMass(f.lines[0].id, 10));
    const r = calculate(f);
    close(r.evaluation!.totals.solids, 0.5);
    close(r.evaluation!.totals.solvent, 9.5);
    // same via a line-level stock in wt%
    const g = form();
    const l = add(g, chem('PVA', { category: 'polymer' }), 'polymer');
    l.stock = { basis: 'wt_percent', value: 5, solventName: 'water' };
    g.constraints.push(C.fixedMass(l.id, 10));
    const r2 = calculate(g);
    close(r2.evaluation!.totals.solids, 0.5);
    close(r2.evaluation!.totals.solvent, 9.5);
  });
});

describe('Case 8 — solvent and inactive additives (fixed solids content)', () => {
  it('20 g at 40 % solids with filler 10 wt% of solids', () => {
    const f = form();
    add(f, chem('Resin', { category: 'polymer' }), 'polymer');
    const fil = add(f, chem('Silica', { category: 'filler' }), 'filler');
    add(f, chem('Toluene', { category: 'solvent' }), 'solvent');
    f.constraints.push(
      C.batch('total', 20),
      C.ratio(C.basis('solids'), 'mass', C.basis('total'), 'mass', 40, 'percent'),
      C.wtPercent(fil.id, 'solids', 10),
    );
    const r = calculate(f);
    expect(r.solve.status).toBe('solved');
    close(r.solve.masses![0], 7.2);
    close(r.solve.masses![1], 0.8);
    close(r.solve.masses![2], 12);
  });
});

describe('Case 9 — commercial polymer with measured equivalent weight', () => {
  it('polyol OH value 56.1 mg KOH/g (EW 1000 g/eq) + HDI at NCO:OH = 1.05', () => {
    const f = form('isocyanate_polyol');
    const pol = add(
      f,
      chem('PPG-2000 (OHV 56.1)', { kind: 'polymer', category: 'polymer', purity: 95, groups: [{ group: 'hydroxyl', count: 2, ew: 56100 / 56.1 }] }),
      'reactive',
    );
    add(f, chem('HDI', { mw: 168.2, groups: [{ group: 'isocyanate', count: 2 }] }));
    const rx = f.reactions[0].id;
    f.constraints.push(C.fixedMass(pol.id, 20), C.stoich(rx, 'A', 1.05));
    const r = calculate(f);
    // OH eq = 20/1000 (no second purity correction); NCO eq = 0.021; HDI = 0.021 × 168.2/2
    close(r.solve.masses![1], (0.021 * 168.2) / 2, 1e-9);
    // molar mass inferred = f × EW (purity-corrected to active basis = 2000 × 0.95)
    close(r.solve.coefficients[0].molarMass, 2 * 1000 * 0.95, 1e-12);
    close(r.evaluation!.lines[0].moles, 0.01, 1e-12); // 0.02 eq / 2
  });
});

describe('Case 10 / C / G — ideal step-growth gelation', () => {
  const A2B3 = (ratioBperA: number) => {
    const f = form('generic_ab');
    f.reactions[0].config.customA = [{ group: 'epoxide', sites: 1 }];
    f.reactions[0].config.customB = [{ group: 'thiol', sites: 1 }];
    add(f, chem('A2', { mw: 200, groups: [{ group: 'epoxide', count: 2 }] }));
    add(f, chem('B3', { mw: 300, groups: [{ group: 'thiol', count: 3 }] }));
    const rx = f.reactions[0].id;
    f.constraints.push(C.batch('total', 10), C.stoich(rx, 'B', ratioBperA));
    return calculate(f);
  };
  it('stoichiometric A2 + B3: p_c = 1/√2 = 0.707107', () => {
    const r = A2B3(1);
    close(item(r.reactions![0].sections, 'pAc')!.value, 1 / Math.SQRT2, 1e-12);
    expect(Math.abs(1 / Math.SQRT2 - 0.707107)).toBeLessThan(1e-6);
  });
  it('off-stoichiometric A2 + B3 with r = 0.4 cannot gel (r·B_A·B_B = 0.8 < 1)', () => {
    const r = A2B3(2.5); // B in excess, r = 1/2.5 = 0.4
    const fs = item(r.reactions![0].sections, 'fsGel');
    expect(fs!.text).toMatch(/Not reachable/);
    expect(fs!.text).toMatch(/0\.8000/);
  });
  it('Carothers/Pinner p_c = 2/f_av for stoichiometric A2 + B3: f_av = 2·6/(3+2) = 2.4 → 0.8333', () => {
    const r = A2B3(1);
    close(item(r.reactions![0].sections, 'carGel')!.value, 2 / 2.4, 1e-12);
  });
  it('post-gel A2 + B3 at p = 0.9: P_A root of 0.729x² − 0.838x + 0.109 = 0', () => {
    const f = form('generic_ab');
    f.reactions[0].config.customA = [{ group: 'epoxide', sites: 1 }];
    f.reactions[0].config.customB = [{ group: 'thiol', sites: 1 }];
    add(f, chem('A2', { mw: 200, groups: [{ group: 'epoxide', count: 2 }] }));
    add(f, chem('B3', { mw: 300, groups: [{ group: 'thiol', count: 3 }] }));
    f.constraints.push(C.value(C.line(f.lines[0].id), 'moles', 3), C.stoich(f.reactions[0].id, 'B', 1));
    f.reactions[0].conversion = 0.9;
    const r = calculate(f);
    const PA = (0.838 - Math.sqrt(0.838 ** 2 - 4 * 0.729 * 0.109)) / (2 * 0.729);
    const PB = 0.1 + 0.9 * PA;
    // n_B3 = 2 mol, junctions = 2(1 − P_B)³, strands = 1.5 × junctions
    const mass = 3 * 200 + 2 * 300;
    const mu = 2 * (1 - PB) ** 3;
    close(item(r.reactions![0].sections, 'p_mu')!.value, (mu / mass) * 1000, 1e-8);
    close(item(r.reactions![0].sections, 'p_nu')!.value, ((1.5 * mu) / mass) * 1000, 1e-8);
    // sol fraction w = w_A P_A² + w_B P_B³
    close(item(r.reactions![0].sections, 'p_wsol')!.value, (600 / 1200) * PA ** 2 + (600 / 1200) * PB ** 3, 1e-8);
  });
  it('monofunctional chain stopper: AA + BB + 1 mol% B (Odian r = N_A/(N_B + 2N_B′)) → Xn = 101 at p = 1', () => {
    const f = form('generic_ab');
    f.reactions[0].config.customA = [{ group: 'carboxylic_acid', sites: 1 }];
    f.reactions[0].config.customB = [{ group: 'hydroxyl', sites: 1 }];
    add(f, chem('AA', { mw: 100, groups: [{ group: 'carboxylic_acid', count: 2 }] }));
    add(f, chem('BB', { mw: 100, groups: [{ group: 'hydroxyl', count: 2 }] }));
    add(f, chem('B', { mw: 100, groups: [{ group: 'hydroxyl', count: 1 }] }));
    f.constraints.push(
      C.value(C.line(f.lines[0].id), 'moles', 1),
      C.value(C.line(f.lines[1].id), 'moles', 1),
      C.value(C.line(f.lines[2].id), 'moles', 0.02),
    );
    f.reactions[0].conversion = 1;
    const r = calculate(f);
    const rOd = 2 / (2 + 2 * 0.02);
    close(item(r.reactions![0].sections, 'p_Xn')!.value, (1 + rOd) / (1 - rOd), 1e-9);
  });
});

describe('Case 11 — contradictory, impossible, underdetermined and redundant constraints', () => {
  const twoLines = () => {
    const f = form();
    const a = add(f, chem('A'), 'additive');
    const b = add(f, chem('B'), 'additive');
    return { f, a, b };
  };
  it('contradictory: total 10 g but A = 6 g and B = 5 g', () => {
    const { f, a, b } = twoLines();
    f.constraints.push(C.batch('total', 10), C.fixedMass(a.id, 6), C.fixedMass(b.id, 5));
    const r = calculate(f);
    expect(r.solve.status).toBe('contradictory');
    const d = r.diagnostics.find((x) => x.code === 'contradictory')!;
    expect(d.constraintIds).toHaveLength(3);
  });
  it('impossible: fractions exceed 100 % (negative mass)', () => {
    const { f, a, b } = twoLines();
    add(f, chem('C'), 'additive');
    f.constraints.push(C.batch('total', 10), C.wtPercent(a.id, 'total', 70), C.wtPercent(b.id, 'total', 50));
    const r = calculate(f);
    expect(r.solve.status).toBe('impossible');
    close(r.solve.masses![2], -2, 1e-9);
  });
  it('underdetermined: names the missing information', () => {
    const { f } = twoLines();
    add(f, chem('C'), 'additive');
    f.constraints.push(C.batch('total', 10));
    const r = calculate(f);
    expect(r.solve.status).toBe('underdetermined');
    expect(r.diagnostics.find((d) => d.code === 'underdetermined')!.message).toMatch(/2 more independent constraints/);
  });
  it('redundant but consistent: solved with a warning', () => {
    const { f, a, b } = twoLines();
    f.constraints.push(C.batch('total', 10), C.fixedMass(a.id, 5), C.wtPercent(b.id, 'total', 50));
    const r = calculate(f);
    expect(r.solve.status).toBe('solved');
    expect(r.diagnostics.some((d) => d.code === 'redundant')).toBe(true);
  });
  it('ratio-only system has no scale', () => {
    const { f, a, b } = twoLines();
    f.constraints.push(C.molarRatio(a.id, b.id, 1, 1));
    f.lines.forEach((l) => (l.chemical.mw = 100));
    const r = calculate(f);
    expect(r.solve.status).toBe('underdetermined');
    expect(r.diagnostics.find((d) => d.code === 'underdetermined')!.message).toMatch(/batch size/);
  });
  it('missing property: a volume constraint without density is refused, not guessed', () => {
    const { f, a } = twoLines();
    f.constraints.push(C.value(C.line(a.id), 'volume', 1), C.batch('total', 5));
    const r = calculate(f);
    expect(r.solve.status).toBe('invalid');
    expect(r.diagnostics.some((d) => d.code === 'missing-property' && /density/.test(d.message))).toBe(true);
  });
  it('unknown functional group content is reported', () => {
    const f = form('epoxy_amine');
    add(f, chem('Mystery epoxy', { groups: [{ group: 'epoxide' }] }));
    add(f, chem('IPDA', { mw: 170.3, groups: [{ group: 'amine_primary', count: 2 }] }));
    f.constraints.push(C.batch('total', 5), C.stoich(f.reactions[0].id, 'B', 1));
    const r = calculate(f);
    expect(r.solve.status).toBe('invalid');
  });
});

describe('Case 12 — theoretical versus actual weighed quantities', () => {
  it('recomputes the actual NCO:OH ratio from weighed masses', () => {
    const f = form('isocyanate_polyol');
    add(f, chem('HDI', { mw: 168.2, groups: [{ group: 'isocyanate', count: 2 }] }));
    add(f, chem('BDO', { mw: 90.12, groups: [{ group: 'hydroxyl', count: 2 }] }));
    f.constraints.push(C.batch('total', 10), C.stoich(f.reactions[0].id, 'A', 1));
    const actual = analyzeMasses(f, [6.6, 3.4]);
    const expected = ((6.6 / 168.2) * 2) / ((3.4 / 90.12) * 2);
    close(actual.evaluation.reactions[f.reactions[0].id].ratio, expected, 1e-12);
  });
});

describe('Case F — rubber compounding (phr)', () => {
  it('NR 60 g + SBR 40 g with 30 phr carbon black and 5 phr ZnO', () => {
    const f = form();
    const nr = add(f, chem('NR', { kind: 'polymer', category: 'polymer' }), 'polymer');
    const sbr = add(f, chem('SBR', { kind: 'polymer', category: 'polymer' }), 'polymer');
    const cb = add(f, chem('N330 carbon black', { category: 'filler' }), 'filler');
    const zno = add(f, chem('ZnO', { category: 'additive' }), 'additive');
    f.constraints.push(C.fixedMass(nr.id, 60), C.fixedMass(sbr.id, 40), C.phr(cb.id, 30), C.phr(zno.id, 5));
    const r = calculate(f);
    close(r.solve.masses![2], 30);
    close(r.solve.masses![3], 5);
    close(r.evaluation!.totals.resin, 100);
  });
});

describe('IPN — two subsystems with a retained dry-mass ratio', () => {
  it('80 wt% thiol–acrylate network : 20 wt% VU network (retained dry basis)', () => {
    const f = form('thiol_michael');
    const r1 = f.reactions[0];
    const r2 = addReaction(f, 'vinylogous_urethane', 'VU network', 1);
    r2.byproductExtent = 1;
    const th = add(f, chem('TMPMP', { mw: 398.55, groups: [{ group: 'thiol', count: 3 }] }));
    const ac = add(f, chem('HDDA', { mw: 226.27, groups: [{ group: 'acrylate', count: 2 }] }));
    const aa = add(f, chem('bisAcAc', { mw: 258.27, groups: [{ group: 'acetoacetate', count: 2 }] }));
    const tr = add(f, chem('TREN', { mw: 146.24, groups: [{ group: 'amine_primary', count: 3 }, { group: 'amine_tertiary', count: 1 }] }));
    aa.reactionIds = [r2.id];
    tr.reactionIds = [r2.id];
    f.constraints.push(
      C.value(C.basis('retained'), 'mass', 10),
      C.stoich(r1.id, 'B', 1),
      C.stoich(r2.id, 'B', 1.05),
      C.ratio(C.reaction(r1.id), 'retainedMass', C.basis('retained'), 'retainedMass', 80, 'percent'),
    );
    const r = calculate(f);
    expect(r.solve.status).toBe('solved');
    const m = r.solve.masses!;
    close(m[0] + m[1], 8, 1e-9);
    const water = 2 * (m[2] / 258.27) * 18.015;
    close(m[2] + m[3] - water, 2, 1e-9);
    void th;
    void ac;
  });
});

describe('Final mass presentation: retained or unknown reaction byproducts',()=>{
  function fixture(){
    const f=form('polyesterification');
    const acid=add(f,chem('Adipic acid',{mw:146.14,groups:[{group:'carboxylic_acid',count:2}]}));
    add(f,chem('Glycerol',{mw:92.1,groups:[{group:'hydroxyl',count:3}]}));
    f.constraints=[C.fixedMass(acid.id,14.614),C.stoich(f.reactions[0].id,'B',1)];
    return f;
  }
  it('states that final mass is unknown without a removed-byproduct extent',()=>{
    const r=calculate(fixture());
    expect(r.solve.status).toBe('solved');
    expect(item(r.composition,'retained')).toBeDefined();
    expect(item(r.composition,'retained')?.value).toBeUndefined();
  });
  it('reports retained byproduct separately without adding it to final mass again',()=>{
    const f=fixture(),rx=f.reactions[0];rx.byproductFate='retained';rx.byproductExtent=1;
    const r=calculate(f);expect(r.solve.status).toBe('solved');
    close(item(r.composition,'retainedBP_'+rx.id)?.value,3.603,1e-8);
    close(item(r.composition,'retained')?.value,r.evaluation!.totals.total,1e-8);
  });
});
