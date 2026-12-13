import {
  branchingFactor,
  carothersLinearXn,
  floryStockmayerAB,
  fWeightAvg,
  macoskoMillerMwAB,
  macoskoMillerPostGelAB,
  macoskoMillerPostGelAA,
  mayoLewisF1,
  meyerLowryConversion,
  skeistDrift,
} from '../src/engine/network';
import { C, calculate } from '../src/engine';
import { industrial } from '../src/engine/groups';
import { add, addReaction, chem, close, form } from './helpers';

const item = (secs: { items: { key: string; value?: number; text?: string; kind?: string }[] }[] | undefined, key: string) =>
  secs?.flatMap((s) => s.items).find((i) => i.key === key);

describe('Carothers', () => {
  it('Xn = (1 + r)/(1 + r − 2rp)', () => {
    close(carothersLinearXn(1, 0.99), 100);
    close(carothersLinearXn(1, 0.5), 2);
    // r = 0.98, p = 1 → (1.98)/(0.02) = 99
    close(carothersLinearXn(0.98, 1), 99);
  });
});

describe('Flory–Stockmayer branching factors', () => {
  it('B = Σnf(f−1)/Σnf for a mixture', () => {
    // 1 mol f=2 + 1 mol f=4: (2 + 12)/(2 + 4) = 14/6
    close(branchingFactor([{ n: 1, f: 2, M: 1 }, { n: 1, f: 4, M: 1 }]), 14 / 6);
    close(fWeightAvg([{ n: 1, f: 2, M: 1 }, { n: 1, f: 4, M: 1 }]), 20 / 6);
  });
  it('A2 + B4 stoichiometric: p_c = 1/√3', () => {
    const g = floryStockmayerAB(1, 1, 1, 3);
    close(g.pLim, 1 / Math.sqrt(3));
  });
});

describe('Macosko–Miller', () => {
  it('A2 + B2, equal masses: Mw = M0(1 + p)/(1 − p) (Flory)', () => {
    const p = 0.9;
    const Mw = macoskoMillerMwAB([{ n: 1, f: 2, M: 100 }], [{ n: 1, f: 2, M: 100 }], p, p)!;
    close(Mw, (100 * (1 + p)) / (1 - p), 1e-12);
  });
  it('A2 + B4 at full stoichiometric conversion: no sol, every B4 a 4-functional junction', () => {
    const pg = macoskoMillerPostGelAB([{ n: 2, f: 2, M: 100 }], [{ n: 1, f: 4, M: 100 }], 1, 1);
    close(pg.solFraction, 0, 1e-9);
    close(pg.junctions, 1, 1e-9);
    close(pg.strands, 2, 1e-9); // ½ × 4 × 1
  });
  it('A_f homo-condensation f = 3 at p = 0.75: P root of 0.75P² − P + 0.25 = 0 → P = 1/3', () => {
    // P = 1 − p + p P² → 0.75P² − P + 0.25 = 0 → roots 1/3 and 1
    const pg = macoskoMillerPostGelAA([{ n: 1, f: 3, M: 100 }], 0.75);
    close(pg.PA, 1 / 3, 1e-9);
    close(pg.solFraction, 1 / 27, 1e-9);
  });
});

describe('Mayo–Lewis terminal model and Skeist drift', () => {
  it('styrene/MMA (r1 = 0.52, r2 = 0.46), f1 = 0.5 → F1 = 0.38/0.745', () => {
    close(mayoLewisF1(0.5, 0.52, 0.46), 0.38 / 0.745, 1e-12);
  });
  it('ideal copolymerization r1 = r2 = 1 → F1 = f1, no drift', () => {
    close(mayoLewisF1(0.3, 1, 1), 0.3, 1e-12);
  });
  it('Skeist integration agrees with the Meyer–Lowry closed form', () => {
    const r1 = 0.52;
    const r2 = 0.46;
    const f10 = 0.2;
    for (const X of [0.2, 0.5, 0.8]) {
      const d = skeistDrift(f10, r1, r2, X);
      close(meyerLowryConversion(f10, d.f1, r1, r2), X, 1e-6);
    }
  });
});

describe('Industrial conversions', () => {
  it('56100/OHV and 4202/%NCO', () => {
    close(industrial.ewFromKohValue(56.1), 1000);
    close(industrial.ewFromNcoPercent(50), 84.04);
    close(industrial.ewFromMmolPerGram(2), 500);
  });
});

describe('Living polymerization (RAFT, ATRP)', () => {
  it('RAFT: MMA : CPDB = 200 : 1, p = 0.5 → Mn = M_CTA + 0.5·200·M_MMA', () => {
    const f = form('raft');
    const mma = add(f, chem('MMA', { mw: 100.12, groups: [{ group: 'methacrylate', count: 1 }] }));
    const cta = add(f, chem('CPDB', { mw: 221.34, category: 'raft_agent', groups: [{ group: 'raft_cta', count: 1 }] }), 'control_agent');
    f.constraints.push(C.value(C.line(cta.id), 'moles', 1e-4), C.molarRatio(mma.id, cta.id, 200, 1));
    f.reactions[0].conversion = 0.5;
    const r = calculate(f);
    expect(r.solve.status).toBe('solved');
    const ra = r.reactions![0];
    close(item(ra.sections, 'MtoC')!.value, 200, 1e-12);
    close(item(ra.sections, 'Mn')!.value, 221.34 + 0.5 * 200 * 100.12, 1e-9);
    expect(item(ra.sections, 'D')!.kind).toBe('unknown');
  });
  it('ATRP with a difunctional initiator: DP per arm = n_M/(2 n_I)', () => {
    const f = form('atrp');
    const m = add(f, chem('MA', { mw: 86.09, groups: [{ group: 'acrylate', count: 1 }] }));
    const ini = add(f, chem('di-EBiB', { mw: 400, category: 'atrp_initiator', groups: [{ group: 'atrp_initiator', count: 2 }] }), 'control_agent');
    f.constraints.push(C.value(C.line(ini.id), 'moles', 1e-3), C.molarRatio(m.id, ini.id, 400, 1));
    f.reactions[0].conversion = 1;
    const r = calculate(f);
    close(item(r.reactions![0].sections, 'DP')!.value, 200, 1e-12);
    close(item(r.reactions![0].sections, 'Mn')!.value, 400 + 400 * 86.09, 1e-9);
  });
});

describe('Silanol self-condensation (A–A)', () => {
  it('trifunctional silanol: α_c = 1/(f_w − 1) = 0.5', () => {
    const f = form('silanol_condensation');
    add(f, chem('Silanetriol', { mw: 150, groups: [{ group: 'silanol', count: 3 }] }));
    f.constraints.push(C.batch('total', 1));
    const r = calculate(f);
    close(item(r.reactions![0].sections, 'gel')!.value, 0.5, 1e-12);
  });
});

describe('Radical chain growth: only nominal quantities', () => {
  it('reports C=C and crosslinker content, refuses Mn and gel point', () => {
    const f = form('radical');
    add(f, chem('MMA', { mw: 100.12, groups: [{ group: 'methacrylate', count: 1 }] }));
    add(f, chem('EGDMA', { mw: 198.22, groups: [{ group: 'methacrylate', count: 2 }] }));
    f.constraints.push(C.value(C.line(f.lines[0].id), 'moles', 0.95), C.value(C.line(f.lines[1].id), 'moles', 0.05));
    const r = calculate(f);
    const ra = r.reactions![0];
    close(item(ra.sections, 'xlMol')!.value, 5, 1e-12);
    close(item(ra.sections, 'ccEq')!.value, (0.95 + 0.1) * 1000, 1e-9);
    expect(item(ra.sections, 'gel')!.kind).toBe('unknown');
    expect(item(ra.sections, 'mn')!.kind).toBe('unknown');
  });
  it('radical thiol–ene with an acrylate warns about mixed-mode polymerization', () => {
    const f = form('thiol_ene');
    add(f, chem('TMPMP', { mw: 398.55, groups: [{ group: 'thiol', count: 3 }] }));
    add(f, chem('HDDA', { mw: 226.27, groups: [{ group: 'acrylate', count: 2 }] }));
    f.constraints.push(C.batch('total', 5), C.stoich(f.reactions[0].id, 'B', 1));
    const r = calculate(f);
    expect(r.reactions![0].warnings.some((w) => /mixed-mode/.test(w))).toBe(true);
  });
});

describe('Functional group ledger', () => {
  it('dual cure: thiol–Michael then radical homopolymerization of the excess acrylate', () => {
    const f = form('thiol_michael');
    const r2 = addReaction(f, 'radical', 'Stage 2 radical', 2);
    add(f, chem('TMPMP', { mw: 398.55, groups: [{ group: 'thiol', count: 3 }] }));
    const ac = add(f, chem('HDDA', { mw: 226.27, groups: [{ group: 'acrylate', count: 2 }] }));
    ac.reactionIds = [f.reactions[0].id, r2.id];
    // 3 mmol SH, 4.5 mmol acrylate (SH : C=C = 1 : 1.5)
    f.constraints.push(C.value(C.line(f.lines[0].id), 'moles', 0.001), C.stoich(f.reactions[0].id, 'B', 1 / 1.5));
    f.reactions[0].conversion = 1; // complete thiol conversion (stated)
    r2.conversion = 0.8; // 80 % of the remaining acrylate (stated)
    const r = calculate(f);
    const acr = r.ledger!.rows.find((x) => x.group === 'acrylate')!;
    // after stage 1: 1.5 mmol of 4.5 mmol remain (1/3); after stage 2: 0.2 × 1/3
    close(acr.remainingFraction, (1 / 3) * 0.2, 1e-9);
    const sh = r.ledger!.rows.find((x) => x.group === 'thiol')!;
    close(sh.remainingFraction, 0, 1e-12);
    const te = r.ledger!.rows.find((x) => x.group === 'thioether')!;
    close(te.produced, 0.003, 1e-12);
  });
});

describe('Rubber elasticity (optional, explicit inputs only)', () => {
  it('affine G = ν R T only when density and temperature are supplied', () => {
    const f = form('generic_ab');
    f.reactions[0].config.customA = [{ group: 'epoxide', sites: 1 }];
    f.reactions[0].config.customB = [{ group: 'thiol', sites: 1 }];
    add(f, chem('A2', { mw: 1000, groups: [{ group: 'epoxide', count: 2 }] }));
    add(f, chem('B4', { mw: 500, groups: [{ group: 'thiol', count: 4 }] }));
    f.constraints.push(C.value(C.line(f.lines[0].id), 'moles', 2), C.stoich(f.reactions[0].id, 'B', 1));
    f.reactions[0].conversion = 1;
    let r = calculate(f);
    expect(item(r.reactions![0].sections, 'p_Gaff')).toBeUndefined();
    f.analysis.networkDensity = 1.1;
    f.analysis.temperatureK = 298.15;
    r = calculate(f);
    // ν = 2 mol strands per (2·1000 + 500) g = 0.8 mmol/g → 0.8·1.1·1000 = 880 mol/m³
    const nuV = (2 / 2500) * 1000 * 1.1 * 1000;
    close(item(r.reactions![0].sections, 'p_Gaff')!.value, (nuV * 8.314462618 * 298.15) / 1e6, 1e-9);
    // phantom: ξ = ν − μ = 2 − 1 = 1 mol
    close(item(r.reactions![0].sections, 'p_Gph')!.value, (nuV / 2 * 8.314462618 * 298.15) / 1e6, 1e-9);
  });
});
