# Validation Report — PolyLab AI 1.4.0-rc.1 (human-centered design v3)

Date of the recorded runs: 2026-12-14 (1.4.0-rc.1, §00; 1.3.0-rc.1, §0) and 2026-12-13 (1.2.0-rc.2, §1–§7). Branch `claude/great-gauss-s1vxxe`.

All results below were produced by commands actually executed in the development container. Nothing is
reported as passing that was not run.

## 00. 1.4.0-rc.1 — runs for the design v3 interface

No file under `src/engine/` was changed in 1.4. The automated results below are **separate from human usability
validation, which was not done**: the five personas of docs/HUMAN_CENTERED_DESIGN.md are simulated.

| Check | Command | Result |
| --- | --- | --- |
| Type check | `npx tsc --noEmit -p .` | pass |
| Unit / reference / round-trip tests | `npx vitest run` | **165 / 165** (10 files; unchanged engine) |
| Production build | `npm run build` | pass |
| Browser e2e | `npm run e2e` | **33 / 33 steps, 0 page/console errors, axe-core 0 violations in 12 views**; initial viewport at 1366 × 768, 1440 × 900, 1920 × 1080 for the epoxy and IPN examples: targets, total and status fully visible |
| Walkthroughs | `npm run e2e:walkthroughs` | **12 / 12 steps**, 0 errors, axe-core 0 violations in 4 views; interaction counts unchanged (1 action for each of the 9 tasks) |
| Persona walkthroughs (new) | `npm run e2e:human` | **8 / 8 steps**, 0 errors, axe-core 0 violations in 4 more views (Settings → Personal, Analysis interpretation, Weigh with next marker, landing with project sidebar) |
| Desktop app (Linux build, Xvfb 1366 × 768) | `npm run desktop:dir`; `POLYLAB_SCALE= / 1.25 / 1.5 npm run e2e:desktop` | **10 / 10 steps at each scale, 0 renderer errors**; initial view (targets, total, status, last row): 100 % all; 125 % status partly below the fold; 150 % total and status below the fold |
| Desktop data (Linux build) | `desktop-data.e2e.mjs seed` / `check` | pass |
| Windows CI | `windows-build.yml` (upgrade source 1.3.0-rc.1, run 49223416501) | see below |

**What the persona walkthroughs check (`e2e/human.e2e.mjs`)**

| Persona (simulated) | Checked behaviour | Result |
| --- | --- | --- |
| P1 first-year student | name in Settings → greeting; New formulation shows "Prepare … of reactive components"; empty state has a *Why:* line; solved state lists satisfied targets, the disclaimer "not a prediction of experimental success or safety", and *Check the analysis* opens Analysis | pass |
| P2 polymer scientist | ratio slider (keyboard →) sets 0.91 and recalculates IPDA, the recalculated cell is flagged as flashed, **one** Undo restores the previous mass; Interpretation states "N–H limiting, Epoxide in 11.1 % excess", *ideal theory* and the gel conversion | pass |
| P2 | entered cell carries the primary rule, calculated cell none, *Fix* gives the warm "fixed" style; legend present | pass |
| P3 technician | Weigh opens with the focus in the first material's input and the "Next" marker on it; after typing and Enter the marker moves to IPDA; "1 of 3 weighed" | pass |
| P4 R&D engineer | IPN summary "Share of total weighed", network-share target in plain words; Analysis mass flow "Weighed in total (precursors)" and "reaction byproduct removed"; composition basis stated | pass |
| P5 returning user | ≤ 4 Continue cards; Move to project "Coatings" → sidebar entry filters the list to 1; *Your materials* DGEBA opens a quick calculation with one row; sidebar collapsed state survives a reload | pass |
| — | series results: "Only columns that change" shows fewer columns than all; header `position: sticky` | pass |
| — | with `prefers-reduced-motion: reduce` the flash animation duration is ≈ 0 | pass |

**Windows CI — run 49229209612 (commit 28ebc2c, windows-latest, screen 1024 × 768): success**

| Step | Result |
| --- | --- |
| Type check and tests | 165 / 165 tests (10 files) |
| Build installer and portable exe | `PolyLab-AI-Setup-1.4.0-rc.1.exe`, `PolyLab-AI-1.4.0-rc.1-portable.exe` |
| Packaged app, 100 % (window 1040 × 736) | 10 / 10 steps; initial view of the 3-material recipe: targets, total, status, last row all visible |
| Packaged app, 125 % (833 × 590) and 150 % (694 × 492) | 10 / 10 steps each; 125 %: targets and all rows visible, total and status below the fold; 150 %: targets visible, rest below the fold (same as 1.3) |
| Upgrade: silent install of **1.3.0-rc.1** (from run 49223416501) → seed data → silent install of 1.4.0-rc.1 | data found and still calculating |
| Silent uninstall, then reinstall | program removed, data folder kept; data found after reinstall |
| Portable exe | window "PolyLab AI 1.4.0-rc.1" opens, uses the same data folder |
| SHA-256 | setup `7c6eb6e76720befb55dc0f41e3470b9002db2907cb72fcf888517cc6aeaf3523`; portable `3d1d07379a3cdd0d6b06ba476b255faf3b1d5241f240c6b78f12cbc4908f11c9` |

## 0. 1.3.0-rc.1 — runs for the redesigned interface

The scientific engine was not changed in 1.3 (no file under `src/engine/` other than `types.ts` and
`series.ts`, which gained series identity, naming and record-snapshot helpers). The 1.2 reference cases below
(§2–§3d) were re-run unchanged and pass.

| Check | Command | Result |
| --- | --- | --- |
| Type check | `npx tsc --noEmit -p .` | pass |
| Unit / reference / round-trip tests | `npx vitest run` | **165 / 165** (10 files; new: `v2-series-records.test.ts`, 7 tests) |
| Browser e2e | `npm run e2e` (1440 × 900, then 1366 × 768, 1440 × 900, 1920 × 1080) | **33 / 33 steps, 0 page/console errors; axe-core 0 violations in 12 views** (workspace landing, recipe, analysis with traceability, weigh, series, IPN recipe, compare, materials, new-material dialog, replace-material dialog, settings, scientific methods) |
| Walkthroughs | `npm run e2e:walkthroughs` (1366 × 768) | **12 / 12 steps** (10 scenarios, interaction counts, narrow windows 683 / 910 / 1092 px), 0 errors, axe-core 0 violations in 4 views |
| Desktop app (Linux build, Xvfb 1366 × 768) | `npm run desktop:dir`; `POLYLAB_SCALE= / 1.25 / 1.5 npm run e2e:desktop` | **10 / 10 steps at each scale, 0 renderer errors**; initial view of a 3-material recipe (targets, total, status, last row): 100 % all visible, 125 % all visible, 150 % total and status below the fold |
| Desktop data (Linux build, real data folder) | `desktop-data.e2e.mjs seed` / `check` | pass |
| Windows CI | `windows-build.yml` | see the table at the end of this section |

**New checks in the e2e scripts (1.3)**

| What | Where | Result |
| --- | --- | --- |
| 3 destinations (Workspace, Materials, Settings); old routes `#/saved`, `#/screening`, `#/home`, `#/weigh/<id>` resolve | workflow | pass |
| Typing over a target asks first; *Keep the target* leaves the value unchanged; *Replace* applies; Undo restores | workflow | pass |
| Series tab: 5 samples saved as **one** series (`[data-saved-series]` count 1), names "… 0.80–1.20" and "… 1.20 — S05"; generating again makes a second series | workflow | pass |
| Workspace: two series → exactly two series groups, each "5 samples"; row count unchanged after reload | workflow | pass |
| Weigh: Enter advances; "3 of 3 weighed" and "2 of 3 within"; review → finalize with reason; finalized inputs read-only; results from actual amounts | workflow | pass |
| Record snapshot: after the ratio is changed to 1.1 the finalized record still shows the snapshot target 2.2512 g and a "recipe was edited" note | workflow | pass |
| Compare page: sticky first column (`position: sticky`), mmol basis, only differences (IPDA shown, DGEBA — fixed 10 g — hidden), CSV export | workflow | pass |
| Initial viewport at 1366 × 768, 1440 × 900, 1920 × 1080: targets, all rows, total, status for epoxy (3 materials) and IPN (5 materials) | workflow | pass |
| Weighing with 1 of 3 inside tolerance: separate counts, no "All materials weighed." | walkthroughs | pass |
| Interaction counts (see docs/UX_SPEC_v2.md §8) | walkthroughs | 1 action for each of the 9 tasks |

**Windows CI — run 49223416501 (commit ece08ed, windows-latest, screen 1024 × 768): success**

| Step | Result |
| --- | --- |
| Type check and tests | 165 / 165 tests (10 files) |
| Build installer and portable exe | `PolyLab-AI-Setup-1.3.0-rc.1.exe`, `PolyLab-AI-1.3.0-rc.1-portable.exe` |
| Packaged app, 100 % (window 1040 × 736) | 10 / 10 steps; initial view of the 3-material recipe: targets, total, status, last row all visible |
| Packaged app, 125 % (833 × 590) and 150 % (694 × 492) | 10 / 10 steps each; 125 %: targets and all rows visible, total and status below the fold; 150 %: targets visible, the rest below the fold |
| Upgrade: silent install of **1.2.0-rc.2** (from run 49162111225) → seed data → silent install of 1.3.0-rc.1 | data found and still calculating |
| Silent uninstall, then reinstall | data kept and found |
| Portable exe | window opens, uses the same data folder |
| SHA-256 | setup `a951579b39b002c5e7b3e3fb60b587373cf650969a87889c99b0a8c9aaf891c3`; portable `9c4270e8e628a745783932be7baf9f074fa524b4de4eef67d82e555edaf900d8` |

An earlier run on commit 1622eca (49223036664) also passed all steps; ece08ed only changed two help texts and documentation.

## 1. Summary of runs

| Check | Command | Result |
| --- | --- | --- |
| TypeScript strict type check | `npx tsc --noEmit -p .` | pass, 0 errors |
| Unit, reference-case and round-trip tests | `npx vitest run` | **158 passed / 158** (9 files, see table below) |
| Production browser build | `npm run build` | pass (bundle ≈ 1.0 MB, ≈ 310 kB gzip; Vite chunk-size warning only) |
| Browser end-to-end workflow | `npm run e2e` (Playwright + Chromium, production build) | **29 / 29 steps, 0 console/page errors** |
| Browser walkthroughs of ten practical scenarios (rc.2) | `npm run e2e:walkthroughs` (1366 × 768) | **10 / 10 scenarios, 0 errors**, axe-core 0 violations in 4 new views (paste preview, weighing, compare, settings) — see §6b |
| Accessibility audit | axe-core 4 inside `npm run e2e` (WCAG 2 A/AA rules) | **0 violations in 9 views** (home, workspace with analysis and details open, series dialog, replace-material dialog, library, new-material dialog, saved projects, settings, scientific methods) |
| Desktop package (Linux, same Electron code) | `npm run desktop:dir` then `xvfb-run -a -s "-screen 0 WxHx24" npm run e2e:desktop` with `POLYLAB_SCALE` | **10 / 10 steps, 0 renderer errors** at 1366×768 (100 %, 125 %) and 1920×1080 (100 %, 150 %) |
| Data kept by the desktop app between runs (real data folder) | `e2e/desktop-data.e2e.mjs seed` then `check` (Linux build) | pass |
| Windows portable .exe, cross-built on Linux | `electron-builder --win portable --x64` | built (110 MB); PE inspection: x64 GUI executable (no console window), 7 icon sizes, version 1.2.0-rc.1 embedded. **Not executed** (no Windows here; Wine aborts in this container) |
| Windows installer + portable on a real Windows runner | GitHub Actions `windows-build.yml` (windows-latest) | see §6 |
| Mutation check (v1.0) | primary-amine sites in epoxy–amine set to 1 | 2 tests failed as expected; restored |

| Test file | Tests | Content |
| --- | --- | --- |
| `reference-cases.test.ts` | 30 | specification cases 1–14, A–G |
| `network-models.test.ts` | 17 | Carothers, FS, MM, Mayo–Lewis, living, silanol, mixed mode |
| `reaction-families.test.ts` | 17 | nine reaction families, §3b |
| `practical-workflows.test.ts` | 12 | lab workflows, §3c |
| `io-roundtrip.test.ts` | 23 | import/export, backup, persistence, migration, §3d |
| `workflow.test.ts` | 18 | series, actual records, versions, templates |
| `ux.test.ts` | 17 | friendly messages, paste parsing, block paste |
| `rc2-interactions.test.ts` | 15 | batch change with fixed amounts (proportional / fixed / refused / batch target / units / unsolved), paste planning incl. dependent columns, decimal commas, header rows |
| `rc2-data-safety.test.ts` | 9 | backup reminder rules, undo copy for restore/reset, corrupt undo copy, storage full keeps old data |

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

## 3b. Reaction-family reference cases (`tests/reaction-families.test.ts`)

Expected values are derived by hand in the test file from stated molar masses and each family's own site
counting, not from engine output. They check the reaction-specific stoichiometry and applicability, not only
the mass balance.

| Family | Case | Checked |
| --- | --- | --- |
| Epoxy–anhydride | DGEBA (M 340.42, EEW 170.21) + MHHPA (AEW 168.19), A/E = 0.90, 1-MI 1 phr | anhydride phr = r·AEW/EEW·100 = 88.9; phr basis explicit vs. default; no byproduct; ester linkages per g; **gel point and network predictions withheld** (see below) |
| Polyesterification | adipic acid + 1,4-butanediol 1 : 1, p = 0.98 | X̄n = 50; water released; M̄n = (m − bonds·M_w)/(N₀ − bonds) |
| Polyesterification | phthalic anhydride + glycerol | anhydride = two acid sites, 0.5 water per site; α_c = 1/√2 |
| Polyamidation | adipic acid + HMDA 1 : 1 per NH₂, p = 0.99 | one NH₂ per COOH (not two N–H); X̄n = 100; M̄n with water removed |
| Thiol–ene | TMPMP + TAIC (allyl), SH : ene = 1 | equimolar masses; p_c = 1/√((f_SH−1)(f_ene−1)) = 0.5; no mixed-mode warning |
| Thiol–ene | TMPMP + TMPTA (acrylate) | mixed-mode (homopolymerisation) warning; shown in the always-visible line |
| Thiol–yne | 1,7-octadiyne + EDDET | one alkyne = two thiol sites; p_c = 1/√3 |
| NIPU | bis(cyclic carbonate) + HMDA | one NH₂ per carbonate; no byproduct; hydroxyurethane count |
| Hydrosilylation | vinyl-PDMS Mn 6000 + PMHS Mn 2000 (8 Si–H), Si–H : vinyl = 1.5 | 30 g V-PDMS → 15 mmol Si–H → 3.75 g PMHS; vinyl conversion at gel 1/√(r·7) with r = 1/1.5; vinyl limiting |
| ROP | L-lactide : BnOH 100 : 1, Sn(Oct)₂ 0.1, p = 0.9 | [M]/[I] 100; DP 90; M̄n = M_I + 90·M_LA; Đ not predicted |
| ROP | 1,4-butanediol initiator | DP per arm 50, M̄n per molecule unchanged |
| ROP | multifunctional monomer | warning that linear DP/M̄n are invalid |
| ROMP | norbornene : initiator 200 : 1, p = 0.5 | DP 100; one chain per initiator molecule (note); limitation on end-group mass |

**Defect found and fixed:** for epoxy–anhydride the generic A–B statistics (one site per anhydride) reported
"No gelation: no component has f ≥ 3" for DGEBA + MHHPA, which is wrong — the chain-wise alternating
mechanism gels. The model is now *stoichiometry only*: gel point, X̄n/M̄n and network items are withheld and
replaced by an explanation. **ROMP:** M̄n includes the whole initiator molecule; real end groups (alkylidene
fragment, quench agent) differ — stated as a limitation.

## 3c. Practical workflows (`tests/practical-workflows.test.ts`)

Monomer substitution (20 mol % of amine groups from TREN at constant NH₂ : AcAc 1.05); crosslinker-content
screening 0–40 mol % via series (ratio held, monotonic); catalyst loading as mol % per epoxide (independent of
batch size); photobase generator 2 mol % per thiol with maximum releasable base and a stated activation yield;
photoacid generator (catalog model: arithmetic only, "no numerical predictions"); two-stage cure (thiol–Michael
then radical, one acrylate line in both subsystems, group ledger); IPN 70 : 30; semi-IPN with a linear polymer
at 30 wt % of solids; 40 % solids dispersion with a dry-binder target; 10 wt % catalyst stock; mol/L stock
(refuses without solution density); rubber compound NR/SBR 70/30, N330 50, ZnO 5, stearic acid 2, S 1.75,
CBS 1 phr, 200 g batch. **12 / 12 pass.**

## 3d. Import/export, persistence and migration (`tests/io-roundtrip.test.ts`)

A round trip passes only if the re-imported data give the **same calculation results**:

- formulation JSON for each of the 6 templates: export → schema validation → import → identical masses and
  identical analysis; foreign files rejected;
- full backup with all templates, an edited formulation with revision history, a 3-member series, an actual
  record, a custom group, a custom chemical with quotes and commas in its name and settings: export → restore
  reproduces every record and every calculation; save → load → save is stable;
- storage full: the write is reported and the previous data stay intact; backup from a newer schema refused;
  migration adds missing built-in chemicals without touching user edits; corrupt storage kept aside;
- chemical-library CSV: all built-in chemicals survive export → CSV text → import with identical properties;
  semicolon/tab files and decimal commas; empty cells stay unknown; unknown groups reported;
- recipe CSV and XLSX for each template contain exactly the on-screen rows; XLSX numbers stored as numbers
  with full value.

**Defect found and fixed:** the library CSV dropped measured equivalent weights (EEW, OH value…) and AHEW, so
a material defined by EW lost its equivalents after export/import. Groups are now written as `id:count@EW`
and an `ahew` column was added (older files still import).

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
reload, series grouped; 25. data persist across reload; 26. three amounts pasted from Excel into the mass column, rows 1–2 selected
with Shift+↓ and copied as tab-separated text; 27. a material replaced in place from its row menu (amount
and target kept); 28. series dialog: Tab stays inside, Escape closes, focus returns to the button;
29. axe-core audit of nine views, then screenshots at three resolutions with no horizontal overflow. Zero
console or page errors.

Defects found by the walkthrough and fixed: clicking a cell and typing appended instead of replacing; Enter on
the total row did not confirm; merely visiting a cell during a conflict turned the calculated value into an
entry; hover-only buttons were unreachable by keyboard/assistive technology; a ratio target with one side
missing produced a generic error. Release candidate: the material search box lacked `aria-controls` /
`aria-activedescendant` while its list was open (found by axe in the replace dialog); colour contrast of
secondary text; a tab list that contained a non-tab button; unlabeled action columns; no `<h1>` in the
workspace; dialogs did not trap or restore focus; menus had no arrow-key navigation.

## 5. Desktop application (`e2e/desktop.e2e.mjs`)

Run against the packaged Linux build (`release/linux-unpacked/polylab-ai`, Electron 45, same `electron/main.cjs`
and same `dist/` as Windows) under Xvfb: window title "PolyLab AI <version>"; page served from `app://polylab`
with no Node.js access; a fetch to the internet is refused; an example opens and calculates; data persist after
quitting and relaunching; Settings → backup writes a JSON file containing the formulation; reset, then restore
from that file brings it back; *Undo restore/reset* puts the pre-restore data back (rc.2); the window fits the
screen work area, the workspace has no horizontal overflow and a dialog opens inside the window (rc.2);
screenshot. **10 / 10 pass** for rc.2 at 1366 × 768 and 1920 × 1080, each at 100 % and with
`--force-device-scale-factor` 1.25 / 1.5 (window 1092 × 615 and 1280 × 720 CSS px, i.e. what a 125 % / 150 %
Windows display gives). Scaling was emulated with Chromium's switch on Linux, not with Windows display settings.

Defect found and fixed: the offline request filter also blocked the app's own files (blank window).

## 6. Windows

**rc.2 — run 49162111225 on commit `28b2381` (windows-latest), conclusion: success.** Steps actually executed
on Windows:
- type check and **158 / 158** tests; installer and portable `.exe` built;
- packaged `PolyLab AI.exe`: desktop e2e **10 / 10** at 100 %, 125 % and 150 % scaling (runner screen
  1024 × 768, so the window is maximised at 1024 × 720, 820 × 576 and 683 × 480 CSS px). The 150 % run first
  failed with a 43 px sideways overflow, which led to the P2 fix in UX_DESIGN §9 (#16);
- **upgrade**: `PolyLab-AI-Setup-1.2.0-rc.1.exe` (from run 49156735913) installed silently → rc.1 started and a
  formulation "Upgrade persistence marker" created in `C:\Users\runneradmin\AppData\Roaming\PolyLab AI` →
  `PolyLab-AI-Setup-1.2.0-rc.2.exe` installed silently over it → rc.2 started, found the formulation and
  calculated it; desktop e2e 10 / 10 against the installed exe;
- **uninstall** (silent): program removed, data folder kept; **reinstall**: formulation still there;
- **portable** `PolyLab-AI-1.2.0-rc.2-portable.exe`: started, window "PolyLab AI 1.2.0-rc.2" appeared, data
  folder used; then stopped.
- SHA-256: setup `57db445ce78d3661c44c3b70dc214d672141a10b3032907d80c6696bb0de634a`, portable
  `6065eaa5c8694b47e701f5d82be5495efca8196322ff224ebabcb859f0996bf5`.

Installs were silent (`/S`); the installer's wizard screens and shortcuts were not looked at. Scaling on the
runner was emulated with `--force-device-scale-factor`, not with Windows display settings.

### rc.1 (for reference)

- Cross-built on Linux: portable `.exe` (inspected, not run). The NSIS installer could not be finished on
  Linux because Wine aborts in this container.
- `.github/workflows/windows-build.yml` builds the installer and the portable `.exe` on `windows-latest`,
  runs type check + unit tests, launches the packaged `PolyLab AI.exe` with the desktop e2e (same 8 steps) and
  uploads the `.exe` files with SHA-256 checksums. Result of the run for this release candidate: **passed** — run 49156735913 on commit `2220e53` (windows-latest): type check and 134 / 134 tests pass on
  Windows; `PolyLab-AI-Setup-1.2.0-rc.1.exe` and `PolyLab-AI-1.2.0-rc.1-portable.exe` built; the packaged
  `PolyLab AI.exe` passed all 8 desktop e2e steps (launch, title/version, no Node.js, offline, persistence across
  restarts, backup → reset → restore). SHA-256: setup `fa36b323…121c8`, portable `7c8d863c…a28d37`
  (full values in the artifact's `SHA256SUMS.txt`). Earlier runs failed on two test-script defects, fixed:
  `URL.pathname` gives `/D:/…` on Windows; a header text hidden on the runner's 1024 × 768 screen (the window
  now also fits small screens).

**Not verified by a person on Windows:** installer wizard screens, Start-menu/desktop shortcuts, uninstall,
SmartScreen behaviour (the executables are not code-signed, so Windows shows "Windows protected your PC" →
*More info* → *Run anyway*), high-DPI scaling, printing to a real printer.

## 6b. rc.2 product audit and walkthroughs

Method: scripted interaction with the production build in Chromium at 1366 × 768, screenshots reviewed by
the developer from a polymer chemist's perspective, followed by fixes and regression tests. The full list of
findings (P0 / P1 / P2) with before/after is in [UX_DESIGN.md §9](UX_DESIGN.md); screenshots are in
`docs/screenshots/rc2/`.

**Break-the-app checks run** (all as browser scripts against the production build; pass = no wrong number,
no stale value shown as valid, no silent change of an entered value):

| Attempt | Result before | After |
| --- | --- | --- |
| Locked catalyst + new total (epoxy–amine, DBU 0.1225 g, total → 25 g) | **P0**: DBU became 0.2475 g | DBU 0.1225 g, total 25.0000 g (browser) and unit tests |
| Change ratio target / MW / functionality / purity | correct recalculation | unchanged |
| Replace a monomer (row menu) | amount/target kept | unchanged |
| Change reaction mechanism with a ratio target | **P1**: ratio silently reinterpreted | notice or removal, Ctrl+Z restores |
| Over-specification (type a mass on a ratio-determined row) | masses "—"; **P1**: focused cell kept the old number | focused cell refreshed |
| Remove a referenced material; undo / redo | correct | unchanged |
| Multi-row / multi-column paste into cells | **P1**: applied without preview; header row shifted values | preview; header rows recognised |
| Decimal commas, mg / kg units, 1 µg and 1 t batches | correct (exponent notation for extremes) | unchanged |
| Missing properties (volume without density) | read-only "—", never guessed | unchanged |
| Reload with an edit not confirmed by Enter | **P1**: edit lost | kept |
| Quick calculation → choose a reaction | correct | unchanged |
| Backup → reset → undo → restore → reload | restore not undoable | undo restore/reset; data identical after reload |

**Walkthroughs** (`e2e/walkthroughs.e2e.mjs`, 10 / 10 pass): 1 VU vitrimer with an added catalyst fixed while
the batch changes (TBD stays 0.0500 g, total 10.0000 g); 2 epoxy–amine dependent-column paste preview, Cancel
leaves values unchanged; 3 thiol–acrylate inverse design ×2 batch and Ctrl+Z; 4 IPN with two reaction systems;
5 polymer-solution dilution (PEGDA-700 2 g fixed, total 10 → 40 g gives THF 38.0000 g; total 1 g refused);
6 rubber phr compound ×3.33 keeps filler fraction; 7 screening series of the N–H : epoxide ratio saved and grouped;
8 lab weighing with deviations, completion and actual ratio; 9 duplicate, modify, compare (differences
highlighted, mmol); 10 backup, reset, undo, restore and restart.
Problems found by the walkthroughs and fixed: header-row paste shift (P1), Sample ID label wrapping (P2), an
unlabelled table header on the weighing page (axe, minor), weak highlight of the selected comparison basis (P2).
An 11th step checks that no page scrolls sideways at 683 and 910 CSS px (150 % on 1024- and 1366-px screens),
added after the Windows CI found such an overflow (P2, fixed).

**These are automated scripts, not human usability studies.** They show that each workflow can be completed
and gives the expected numbers; they do not measure how easy, fast or understandable the workflows are for
people.

## 7. Not validated / out of scope

- Family-specific reference cases are still missing for epoxy–acid/phenol/hydroxyl/thiol, thiol–isocyanate,
  aza-Michael, isocyanate–amine, imine, cyclotrimerization and NMP (status *implemented*: they share the
  validated engine).
- No comparison against experimental gel points. Measured gel points can deviate from the ideal
  Flory–Stockmayer values in either direction (cyclization, unequal reactivity, selectivity, phase separation).
- Only Chromium (browser) and Electron/Chromium (desktop) were run; Firefox and Safari were not tested.
- No screen-reader session with a real user; no usability test with lab users.
