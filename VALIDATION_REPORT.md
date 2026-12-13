# Validation Report — PolyLab AI v1.0.0

Date of the recorded run: 2026-12-13. Branch `claude/great-gauss-s1vxxe`.

All results below were produced by commands actually executed in the development container. Nothing is
reported as passing that was not run.

## 1. Summary of runs

| Check | Command | Result |
| --- | --- | --- |
| TypeScript strict type check | `npx tsc --noEmit -p .` | pass, 0 errors |
| Unit / reference-case tests | `npx vitest run` | **77 passed / 77** (4 files; 65 engine/workflow + 12 UX-layer tests) |
| Production build | `npm run build` (`tsc --noEmit && vite build`) | pass (bundle ≈ 1.0 MB, 306 kB gzip; Vite warns about chunk size > 500 kB) |
| Browser end-to-end workflow | `npm run e2e` (Playwright + Chromium against `vite preview`) | **25 / 25 steps passed, 0 browser console/page errors** (v1.1 walkthrough) |
| Mutation check | temporarily set primary-amine sites in epoxy–amine to 1 | 2 tests failed (Cases 3 and A) as expected; file restored, suite green |

Tolerances: relative 1e-9 unless stated (helper `close(a, b, tol)` in `tests/helpers.ts`).

## 2. Reference cases from the specification

Molar masses are computed from formulas with IUPAC abridged atomic weights (C 12.011, H 1.008, N 14.007,
O 15.999, S 32.06…), e.g. TREN C₆H₁₈N₄ = 146.238 g/mol, DGEBA C₂₁H₂₄O₄ = 340.419 g/mol, H₂O = 18.015 g/mol.

### Case 1 — simple mass fractions
10 g total, A = 50 wt %, B = 30 wt %, C free → 5 / 3 / 2 g; mass balance closes. **Pass.**

### Case 2 / B — equimolar HDI + 1,4-butanediol, 10 g
n(M_HDI + M_BDO) = 10 g ⇒ n = 10/(168.196 + 90.122). Carothers at r = 1, p = 0.99:
X̄n = (1 + 1)/(1 + 1 − 2·0.99) = **100** (molecule counting gives the same, 100). M̄n = m/(2n·0.01). M̄w equals
the Macosko–Miller A2 + B2 value. The FS result reads "No gelation" (f = 2). **Pass.**

### Case 3 — off-stoichiometric epoxy–amine (DGEBA + IPDA, N–H : epoxide = 0.9)
IPDA: 2 NH₂ × 2 N–H = f 4; DGEBA f 2. r = 0.9 (amine limiting), B_epoxide = 1, B_amine = 3.
p_N–H,c = 1/√(0.9·1·3) = **0.6086**, p_epoxide,c = 0.9·0.6086 = 0.5477. Masses from N–H eq = 0.9 × epoxide eq.
AHEW given *as supplied* (60 g/eq, purity 90 %) is used directly: m_amine = (60/187)·100 g per 100 g of an
EEW-187 resin — purity **not** applied twice. **Pass.**

### Case 4 / §15 — thiol–acrylate inverse design
Reactive mass 5.000 g, SH : C=C = 1.03, EDDET : TMPMP = 6 : 1 (mol), BDDA = 50 mol % of the diacrylates
(BDDA + HDDA), DMPA = 1 wt % relative to reactive (0.0500 g; total 5.0500 g).
With x = n(TMPMP): SH = (12 + 3)x = 15x; diacrylate moles n_DA = 15x/(2·1.03); masses
6x·M_EDDET, x·M_TMPMP, ½n_DA·M_BDDA, ½n_DA·M_HDDA; x fixed by the 5 g sum.
Thiol population f_w = (6·2² + 1·3²)/(6·2 + 1·3) = 33/15 = 2.2 ⇒ B_SH = **1.2**; B_C=C = 1.
Ideal gel: p_C=C,c = 1/√((1/1.03)·1·1.2) = **0.9265**. **Pass.**

### Case 6 — partial substitution of one diacrylate by another
HDDA = 80 mol % of the diacrylates (BDDA 20 mol %) at a fixed total diacrylate amount n_DA:
m_BDDA = 0.2·n_DA·M_BDDA, m_HDDA = 0.8·n_DA·M_HDDA. **Pass.**

### Case 5 / A / D — vinylogous urethane, reaction-dependent functionality of TREN
TREN in epoxy–amine: f = 6 (N–H); in VU: f = 3 (NH₂); tertiary N: 0 in both. **Pass.**
10 mmol bis-acetoacetate (20 mmol AcAc) + TREN at NH₂ : AcAc = 1.05 ⇒ NH₂ = 21 mmol ⇒ **7 mmol TREN**
(1.0237 g). At complete conversion of the limiting AcAc: water = 20 mmol = **0.3603 g** (20 × 18.015 mg),
residual NH₂ = **1 mmol**, vinylogous-urethane groups = 20 mmol per (m₀ − 0.3603 g). Gel: B_AcAc = 1,
B_NH₂ = 2, r = 20/21 ⇒ p_AcAc,c = 1/√((20/21)·2) = √(21/40) = 0.7246. Retained dry-mass constraint is
refused (status *invalid*) until the extent is stated, then solved. **Pass.**

### Case 7 / E — catalyst stock solution and dispersions
DBU 0.1 mol/L stock (ρ 1.32 g/mL) at 1 mol % per SH: 2.000 mL = 2.640 g solution, active DBU = n·152.24 g,
solvent = remainder. 10 g of a 5 wt % dispersion supplies **0.5 g solids and 9.5 g liquid**, both when given as
a stock and as a solids-content material. **Pass.**

### Case 8 — solvent and inactive additives
20 g at 40 % solids, filler = 10 wt % of solids ⇒ resin 7.2 g, filler 0.8 g, solvent 12 g. **Pass.**

### Case 9 — commercial polymer with measured EW
Polyol OH value 56.1 mg KOH/g ⇒ EW = 56100/56.1 = 1000 g/eq; 20 g ⇒ 0.02 eq OH. NCO : OH = 1.05 ⇒
0.021 eq NCO ⇒ m_HDI = 0.021 × 168.2 / 2 g. Nominal f = 2 with 95 % purity ⇒ inferred M = 2·1000·0.95 g/mol,
n = 0.01 mol. **Pass.**

### Case 10 / C / G — ideal gelation
- A2 + B3 stoichiometric: p_c = 1/√2 = **0.707107**. **Pass.**
- A2 + B3 with r = 0.4: r·B_A·B_B = 0.4·1·2 = 0.8 < 1 ⇒ **gel not reachable**, reported with the value 0.8000. **Pass.**
- Carothers/Pinner for the same system: f_av = 2·6/(3 + 2) = 2.4 ⇒ p_c = 0.8333 (shown for comparison). **Pass.**
- Post-gel A2 + B3 at p = 0.9 (Macosko–Miller): P_A is the root in (0, 1) of 0.729x² − 0.838x + 0.109 = 0;
  junction (μ), strand (ν = 1.5μ) concentrations and sol fraction w_s = ½P_A² + ½P_B³ match. **Pass.**
- Monofunctional chain stopper: AA + BB + 1 mol % monofunctional B ⇒ Odian r = N_A/(N_B + 2N_B′),
  X̄n = (1 + r)/(1 − r) = 101 at p = 1. **Pass.**

### Case 11 — invalid specifications
| Situation | Expected | Result |
| --- | --- | --- |
| total 10 g, A = 6 g, B = 5 g | contradictory, 3 constraints named | pass |
| fractions > 100 % | impossible, negative mass −2 g reported | pass |
| missing constraints | underdetermined, "2 more independent constraints" | pass |
| redundant but consistent | solved + redundant warning | pass |
| only ratios | underdetermined, asks for a batch size | pass |
| volume without density | invalid, names the density | pass |
| reactive group content unknown | invalid | pass |

### Case 12 — theoretical vs actual
Actual weighed masses recompute the NCO : OH ratio exactly; deviations (g and %) are reported; unrecorded lines
are listed as missing (never replaced by targets). **Pass.**

### Case 13 — series
NH₂ : AcAc varied 0.9 → 1.3 with the acetoacetate amount fixed; a second series varies a fixed amount given in
mmol (display unit respected). **Pass.**

### Case 14 — persistence and export
Database round trip, revision snapshots + restore, duplicate (new id, parent link), reproducibility after library
edits (snapshots), corrupt data kept aside, invalid backups rejected, legacy prototype materials migrated
(EEW/OH value/%NCO converted), CSV/XLSX/JSON/recipe exports produced. **Pass.**

### Case F — rubber (phr)
NR 60 g + SBR 40 g (resin basis = 100 g), 30 phr carbon black ⇒ 30 g, 5 phr ZnO ⇒ 5 g. **Pass.**

### IPN — two subsystems
Thiol–acrylate network : VU network = 80 : 20 wt % on the retained dry basis (VU water removed at the stated
extent): m₁ + m₂ = 8 g and m₃ + m₄ − m_water = 2 g. **Pass.**

## 3. Model tests (`tests/network-models.test.ts`)

Carothers formula; B for a mixture; A2 + B4 p_c = 1/√3; Flory M̄w = M₀(1 + p)/(1 − p) for A2 + B2;
A2 + B4 at full conversion (no sol, all B4 4-functional junctions); A_f homo-condensation f = 3 at p = 0.75
(P = 1/3); Mayo–Lewis styrene/MMA (r₁ 0.52, r₂ 0.46, f₁ 0.5 ⇒ F₁ = 0.38/0.745); ideal copolymerization;
Skeist vs Meyer–Lowry; 56100/OHV and 4202/%NCO; RAFT MMA : CPDB 200 : 1 at p 0.5 ⇒ M̄n = M_CTA + 100·M_MMA;
ATRP difunctional initiator (DP per arm); trifunctional silanol α_c = 0.5; radical systems report nominal
quantities only and refuse M̄n/gel point; thiol–ene + acrylate mixed-mode warning; dual-cure group ledger;
affine G only with density and temperature. **17 / 17 pass.**

## 4. End-to-end browser workflow (`e2e/workflow.e2e.mjs`)

Run against the production build in headless Chromium (1440 × 900, then 1366 × 768, 1440 × 900, 1920 × 1080):

1. home shows Quick calculation / Design formulation and four navigation items; 2–7. each of the 6 examples
opens **Ready to weigh**; 8. quick calculation DGEBA 10 g + IPDA 2.3 g (no reaction) → total 12.3000 g,
81.30 / 18.70 wt %; 9. a reaction is only suggested; 10. design formulation (epoxy–amine, 10 g): with DGEBA
only the status asks for the missing N–H material, with IPDA → ready, total 10.0000 g; 11. ratio edited in
place to 0.9; 12. total typed as 20 g; 13. typing 5 g for DGEBA → "cannot satisfy the target N–H : Epoxide
ratio", undo restores 20.0000 g; 14. removing the ratio target → "One more quantity or target is needed",
Ctrl+Z restores; 15. locking a calculated amount; 16. adding DBU and a new custom material from the table;
17. scientific analysis and equations/DOF render; 18. pasted rows "DGEBA⇥10⇥g / IPDA⇥2.3⇥g" → 12.3000 g;
19. series of 5 ratios (0.8–1.2) generated and saved from the workspace; 20. CSV and Excel downloads from the
header; 21. lab record + saved version; 22. library search, favourite, recently used, essentials-only new
material form, CSV export; 23. Settings → scientific methods, `#/screening` redirect; 24. persistence across
reload, series grouped; 25. screenshots at three resolutions with no horizontal overflow. Zero console or page
errors.

Defects found by the walkthrough and fixed: clicking a cell and typing appended instead of replacing; Enter on
the total row did not confirm; merely visiting a cell during a conflict turned the calculated value into an
entry; hover-only buttons were unreachable by keyboard/assistive technology; a ratio target with one side
missing produced a generic error.

## 5. Not validated / out of scope in v1.0

- Family-specific reference cases for epoxy–anhydride/acid/phenol/hydroxyl, thiol–ene/yne/isocyanate,
  aza-Michael, polyurea, polyester/polyamide, imine, NIPU, hydrosilylation, cyclotrimerization, NMP, ROP, ROMP
  (status *implemented*; they share the validated step-growth/living engine).
- No comparison against experimental gel points (real systems gel later than ideal FS because of
  cyclization; earlier/later with unequal reactivity).
- Accessibility audit and cross-browser testing (only Chromium was run).
