/** INDEPENDENT AUDIT — WP6 network theory vs closed-form analytical references. */
import { it } from 'vitest';
import { macoskoMillerPostGelAB, macoskoMillerMwAB, floryStockmayerAB, carothersPinnerGel, carothersLinearXn, moleculeCountingXn, branchingFactor } from '../src/engine/network';
const log = (...a: unknown[]) => console.log('[WP6]', ...a);
// A2 (M_A) + B4 (M_B), stoichiometric (2 mol A2 : 1 mol B4), p_A = p_B = p.
const MA = 100, MB = 200;
const A = [{ n: 2, f: 2, M: MA }], B = [{ n: 1, f: 4, M: MB }];
const pc = 1 / Math.sqrt(3);
function exactPostGel(p: number) {
  // Closed form: P_B = y with y^2 + y + 1 = 1/p^2 (non-trivial root), P_A = 1 - p + p y.
  const y = (-1 + Math.sqrt(4 / (p * p) - 3)) / 2;
  const PA = 1 - p + p * y ** 3, PB = y; // P_A = 1 - p + p P_B^(g-1)
  const mass = 2 * MA + MB;
  const sol = (2 * MA / mass) * PA ** 2 + (MB / mass) * PB ** 4;
  const q = 1 - PB; // arm of a B4 leads to the gel
  const X3 = 4 * q ** 3 * PB, X4 = q ** 4;
  return { PA, PB, sol, mu: X3 + X4, nu: (3 * X3 + 4 * X4) / 2 };
}
it('Flory–Stockmayer, Carothers, molecule counting', () => {
  const fs = floryStockmayerAB(4, 4, branchingFactor(A)!, branchingFactor(B)!);
  log('FS A2+B4 pc', fs.pLim, 'exact', pc, 'rel', (fs.pLim - pc) / pc);
  const fs2 = floryStockmayerAB(4, 4 / 0.8, 1, 3); // r = 0.8 → pc = 1/sqrt(0.8·3)
  log('FS r=0.8 pc', fs2.pLim, 'exact', 1 / Math.sqrt(2.4));
  log('Carothers A2+B4 (N=3, eq=4): pc', carothersPinnerGel(4, 3).pc, 'exact', 2 / (8 / 3));
  log('Carothers linear r=1 p=0.99 Xn', carothersLinearXn(1, 0.99), 'exact 100; molecule counting', moleculeCountingXn(2, 0.99 * 2 / 2 * 1, 0, 0).Xn);
});
it('Macosko–Miller Mw pre-gel vs Flory linear and divergence', () => {
  for (const p of [0.5, 0.9, 0.99]) {
    const Mw = macoskoMillerMwAB([{ n: 1, f: 2, M: 100 }], [{ n: 1, f: 2, M: 100 }], p, p)!;
    log(`linear A2+B2 p=${p}: Mw=${Mw.toFixed(6)} exact Flory M(1+p)/(1-p)=${(100 * (1 + p) / (1 - p)).toFixed(6)}`);
  }
  for (const d of [1e-2, 1e-4, 1e-6]) log(`A2+B4 Mw at p=pc(1-${d}):`, macoskoMillerMwAB(A, B, pc * (1 - d), pc * (1 - d))?.toExponential(4));
});
it('post-gel sol fraction, junctions, strands vs closed form, including near the gel point', () => {
  for (const d of [0.5, 1e-1, 1e-2, 1e-3, 1e-4, 1e-5, 1e-6, 1e-7, 1e-8]) {
    const p = Math.min(1, pc * (1 + d));
    const t0 = performance.now();
    const g = macoskoMillerPostGelAB(A, B, p, p);
    const ms = performance.now() - t0;
    const e = exactPostGel(p);
    log(`δ=${d.toExponential(0)} p=${p.toFixed(9)} | gel frac engine=${g.gelFraction.toExponential(4)} exact=${(1 - e.sol).toExponential(4)} | ν engine=${g.strands.toExponential(4)} exact=${e.nu.toExponential(4)} | μ engine=${g.junctions.toExponential(4)} exact=${e.mu.toExponential(4)} | P_B err=${Math.abs(g.PB - e.PB).toExponential(1)} | ${ms.toFixed(0)} ms`);
  }
});
