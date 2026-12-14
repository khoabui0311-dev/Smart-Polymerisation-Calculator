# PolyLab AI — Independent Audit, Part 2: WP5 (data integrity and security), WP6 (scientific analysis), WP7 (theory and methods), UX and architecture

**Date:** 2026-12-14
**Candidate (unchanged, re-verified):** `7384e5d372da67e71d53bea3aaf68c8613cde81b`; tree `eda8b7442f670f98c3170eb760114065bb971c2b`. The branch head `chatgpt/visual-2.2-hardening` still points to this commit.
**Continues:** `AUDIT_REPORT.md` (WP1–WP4, release gate) in this folder.
**Scope received:** WP5, WP6 and WP7 in full, plus the UX and architecture assessments and the final verdict.
**Method:**
- Disposable temporary folders and fresh browser profiles only.
- Isolated audit scripts in `evidence/`.
- Analytical reference values written independently of the engine.
- No production code was modified.

Every finding gives its severity, reproduction, expected and observed results, source location (file:line at 7384e5d), evidence, and a recommended regression test.

---

## 0. Final release verdict (all work packages)

**NOT QUALIFIED.** The verdict from Part 1 stands, and is reinforced.

### Blocking

1. **R-1 — the candidate's own CI fails** (Windows desktop smoke test; no installer). It reproduces deterministically on Linux. This audit found the root cause (section 1, D-9): the bug is real, not a test artefact.

### High

| Id | Finding |
|---|---|
| S-1 | phr default basis includes the hardener (Part 1) |
| S-2 | *solved* despite a violated constraint (Part 1) |
| D-1 | CSV material round trip changes chemistry by +39 % (Part 1) |
| M-1 | non-volatile liquids reported as volatile solvent (Part 1) |
| **D-6** | local data written by a newer schema version is replaced by an empty database at start-up; the only copy is a single overwritable slot |

### Medium

| Id | Finding |
|---|---|
| D-4 | stale write lock after a crash blocks all saving |
| D-5 | workspaces cannot be created, and daily saves fail, on filesystems without hard links (FAT/exFAT, some shares) |
| D-7 | a large corrupt local store gives a blank page |
| N-2 | false "No OH groups are present" claim in a sequential dual cure |
| N-3 | inconsistent residuals for a shared population in simultaneous reactions |
| U-1 | "Effective crosslink density" headline contradicts the engine's own definition |
| Part 1 | S-3, D-2, D-3, A-1 |

### What is sound

- **WP6 core numerics:** independent closed-form checks matched to ≤ 1e-12 for:
  - Flory–Stockmayer;
  - Carothers/Pinner;
  - Macosko–Miller M̄w;
  - post-gel sol fraction, junctions and strands (away from p_c);
  - M_c and the rubber moduli;
  - RAFT/ROP target DP and M̄n;
  - Skeist/Meyer–Lowry;
  - byproduct and residual-site conservation in staged ledgers.
- **Live-workspace file handling:** robust against external edits, concurrent writers, failed writes, symlinks and expired tokens.
- **Electron hardening:** contextIsolation, sandbox, no nodeIntegration, sender verification, offline request filter. User strings in the printable recipe are escaped (0 of 15 injected fields executed).

---

## 1. WP5 — Data integrity and security

**Evidence:**
- `evidence/wp5-workspace.audit.test.ts` drives `electron/workspace.cjs` directly in temporary folders;
- `evidence/wp5-local-recovery.mjs` drives the real web build in Chromium with fresh profiles;
- `evidence/wp5-xss.audit.test.ts`;
- the Linux desktop run `evidence/desktop-linux.log` from Part 1.

### 1.1 Verified behaviour (passes)

| Area | Test | Observed |
|---|---|---|
| Atomic save | temp file + fsync + rename; failing `rename` (simulated ENOSPC) | original file unchanged; no tmp or lock left behind; next save succeeds |
| Daily backups | 3 saves across two UTC days (injected clock) | `2026-12-14.json` = state before the first change of day 1; `2026-12-15.json` = state before the first change of day 2; `.previous.json` = last state ✔ |
| External modification | file rewritten by another program, then autosave | save refused ("Workspace changed externally. Autosave stopped…"); external content preserved ✔ |
| Concurrent writers | two managers on the same file (e.g. two PCs on a share) | first save wins; second refused with a conflict; no lost update ✔ |
| Switching | target changed between selection and activation; token reused | refused; active workspace unchanged; "selection expired" ✔ |
| Validation | invalid JSON, wrong `app`, schema 2 to the main process | refused ✔ |
| Symlinks | workspace path is a symlink | refused ("regular JSON file") ✔ |
| Corrupt location config | malformed `polylab-workspace-location.json` | bootstrap error; app shows "Workspace could not be opened" (desktop e2e) ✔ |
| Undo | keepUndo / readUndo | round trip ✔ |
| IPC security | `main.cjs:133-146` `trusted()` | only the main window's main frame at `app://polylab` may call. Paths come only from native dialogs. 100 MB caps. |
| Renderer isolation | `main.cjs:61`; desktop e2e steps 2–3 passed on Linux | `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`; page has no Node access; internet requests refused |
| Print window XSS | `<img onerror>` injected into 15 user fields (names, lot, notes, operator, sample id, description, reaction name…) | 0 unescaped occurrences ✔ |

### 1.2 Findings

#### D-9 (Blocking, root cause of R-1) — save indicator stays "Not saved" after a successful recovery copy

- **Reproduction:**
  1. Open a live workspace.
  2. Edit the file externally.
  3. Edit in PolyLab, so autosave stops and shows "Not saved".
  4. Choose **Save recovery copy…** and pick an empty folder.

  Automated: `e2e/desktop.e2e.mjs` step 12, or `evidence/desktop-linux.log`.
- **Expected:** after the recovery file is written, the indicator reads "Saved to workspace".
- **Observed:** the recovery file is written correctly. Its content was verified, and the location shows `recovered/polylab-workspace.json`. The indicator still reads **"Not saved"**, which fails CI on Windows and on Linux.
- **Source:**
  - `src/ui/store.tsx:191` — `data = dbRef.current` for `fork`;
  - `store.tsx:197` — `setDb(data)` with the **same object reference**, so React bails out;
  - `store.tsx:171-180` — the save-status effect runs only when the `db` reference changes, so `saveError` is never cleared.
- **Recommendation:** clear `saveError` and set `savedAt` explicitly after a successful `workspaceActivate`, or key the save status on an explicit save generation rather than object identity.
- **Regression test:** the existing desktop e2e step, plus a unit test of the store's fork path asserting `saveError === undefined` after activation.

#### D-6 (High) — newer-schema local data replaced by an empty database

- **Reproduction:** `evidence/wp5-local-recovery.mjs`, scenario `future-schema`. Put a schema-2 database in `localStorage['polylab.db.v1']` (the situation after a downgrade, or after an older copy opens a newer profile), then start the app.
- **Expected:** the app refuses to start editing, or opens read-only. The newer data stays at its own key, untouched, with a clear "made with a newer version" message.
- **Observed:**
  - the app starts with an empty database;
  - within ~1.5 s the main key holds a new **empty** schema-1 database;
  - the original is kept only under `polylab.db.v1.corrupt` (screenshot `wp5-future-schema.png`).
  - A second corruption event **overwrites** that single slot (verified in `wp5-workspace.audit.test.ts`, "second corruption overwrites earlier .corrupt copy: true").
- **Source:**
  - `src/storage/db.ts:186-197` (`loadDatabase`: corrupt or unsupported → `emptyDatabase()`, one `.corrupt` slot);
  - `src/ui/store.tsx:171-180` (immediate save of the empty database).
- **Recommendation:**
  - distinguish "newer schema" from "corrupt";
  - never auto-save over the main key after a failed load;
  - keep timestamped recovery slots, or block editing until the user exports or recovers.
- **Regression test:** seed a schema-2 store and load the app. Assert that the main key is byte-identical after 5 s and that editing is blocked or flagged.

#### D-7 (Medium) — large corrupt local store gives a blank application

- **Reproduction:** `wp5-local-recovery.mjs`, scenario `corrupt-large`: a 2.7 MB malformed store, at the browser's ~5 MB quota.
- **Expected:** a recovery screen with export or reset options.
- **Observed:** an uncaught `QuotaExceededError` while copying to `.corrupt` (`db.ts:195`), raised during the initial `useMemo` (`store.tsx:119`). The page is **blank**, with no message (`wp5-corrupt-large.png`). The original data stays in place, so there is no data loss, but the app cannot be used without developer tools.
- **Recommendation:** wrap the `.corrupt` copy in try/catch, and show the recovery UI with a "download raw data" action.
- **Regression test:** a unit test of `loadDatabase` with a KV whose `setItem` throws, plus a browser e2e checking that the recovery text is visible.

#### D-4 (Medium) — stale write lock after a crash blocks every save

- **Reproduction:** `wp5-workspace.audit.test.ts`, "crash leftovers". Create `<workspace>.write-lock`, as a process killed inside `withLock` would leave behind, then start a new manager.
- **Expected:**
  - the lock is detected as stale (owner PID or age), or the UI offers guided recovery;
  - the user is not left with "autosave stopped" forever.
- **Observed:**
  - bootstrap succeeds, so the user can edit;
  - every save, and detach, fails with "Workspace write lock exists… inspect the lock before manually removing it";
  - no UI path removes the lock.
- **Source:** `electron/workspace.cjs:29-34`. The lock is an empty file with no owner, PID or timestamp.
- **Recommendation:**
  - write PID, host and timestamp into the lock;
  - on bootstrap, offer a verified recovery (the file hash is unchanged since the last good save).
- **Regression test:** a stale lock at bootstrap → a recoverable state, with no silent overwrite.

#### D-5 (Medium) — filesystems without hard links

- **Reproduction:** `wp5-workspace.audit.test.ts`. `fs.linkSync` is replaced with an EPERM thrower, to simulate FAT32/exFAT USB drives or some SMB shares.
- **Observed:**
  - **create workspace** fails;
  - opening an existing workspace on such a volume works until **the first save of a new UTC day**, when creating the daily backup (`atomic(..., create=true)` → `linkSync`) throws and the whole save fails;
  - retries fail the same way.
- **Source:** `electron/workspace.cjs:25` (`linkSync` for exclusive creation) and `:83-84` (daily backup).
- **Expected:** use exclusive creation with a fallback (`open(..., 'wx')` + rename + verify), or report that the volume is unsupported when the workspace is opened.
- **Unverified:** behaviour on a real exFAT or SMB volume. The linkSync error code there may differ, and this environment has no such volume.
- **Regression test:** a mocked `linkSync` failure → workspace creation and daily backups still succeed, or the volume is refused clearly at open time.

#### Low-severity WP5 observations (no reproduction needed beyond reading the code)

- **L-1** `workspace.cjs` `checked()` validates only the top-level shape. Full schema validation happens in the renderer before saving, so this is defence-in-depth only. The audit showed structurally invalid content is accepted by the main process.
- **L-2** No directory fsync after `rename`. On Linux a power cut can lose the rename. Not relevant on Windows.
- **L-3** Daily backups are never pruned: up to one file per day, ≤100 MB each. A design choice; disk use should be documented.
- **L-4** There is no Content-Security-Policy meta tag in `dist/index.html`. The print window (`about:blank`, allowed at `main.cjs:79-83`) is same-origin with the main window and so could reach `window.opener.polylabFiles`. Today escaping is complete (tested), but a CSP would make one future escaping mistake non-fatal.
- **L-5** DevTools is in the production View menu (`main.cjs:118`). Acceptable for a local scientific tool; document it.

### 1.3 WP5 — not verified

- Real Windows NTFS, exFAT and network-share behaviour (only simulated).
- Power-loss durability (needs hardware or VM fault injection).
- The renderer's behaviour when the desktop live workspace grows beyond 100 MB.
- Electron version CVE status (no network access to advisories).
- Code signing of the installer (no installer exists for this candidate).

---

## 2. WP6 — Scientific analysis

**Evidence:** `evidence/wp6-network.audit.test.ts` and `evidence/wp6-stages.audit.test.ts`.

The references were derived by hand. For A₂ + B₄ at stoichiometry, the post-gel equations reduce to the quadratic y² + y + 1 = 1/p², with P_B = y and P_A = 1 − p + p y³. That gives exact P values, sol fraction, X₃, X₄, μ_e and ν_e. (The auditor's own first draft wrote P_A = 1 − p + p y. Its mismatch with the engine was traced to the reference, which was corrected before any conclusion was drawn.)

### 2.1 Verified against analytical references

| Quantity | Case | Engine | Reference | Agreement |
|---|---|---|---|---|
| Flory–Stockmayer p_c | A₂+B₄, r = 1 | 0.5773502692 | 1/√3 | exact |
| FS p_c | r = 0.8, B_A=1, B_B=3 | 0.6454972244 | 1/√2.4 | exact |
| FS p_c | A₂+B₃ polyester (glycerol/adipic) | 0.7071067812 | 1/√2 | exact |
| Carothers/Pinner p_c | A₂+B₄ (N=3, eq=4) | 0.75 | 2/f_av | exact |
| Carothers X̄n | r=1, p=0.99 | 100.0000 | 100 | exact |
| Macosko–Miller M̄w | linear A₂+B₂, p = 0.5/0.9/0.99 | 300 / 1900 / 19900 | Flory M(1+p)/(1−p) | exact |
| M̄w divergence | A₂+B₄, p = p_c(1−δ) | ∝ 1/δ (2.3e4, 2.3e6, 2.3e8) | pole at p_c | ✔ |
| Sol/gel fraction | A₂+B₄, δ = 0.5…1e-4 above p_c | e.g. 0.986349, 0.528180, 0.071942 | closed form | ≤ 1e-12 abs. |
| μ_e, ν_e | same | matches to 4–5 significant figures | closed form | ✔ |
| Example recipe (UI) | DGEBA 10 g + IPDA, N–H:epoxide 0.9, full conversion of N–H | FS 60.86 %, C/P 80.56 %, ν_e 1.885 mmol/g, μ_e 1.022 mmol/g, M_c 530.5 g/mol | hand: 1/√2.7 = 0.6086; f_av = 2.4826 → 0.8056; P = 0.100925 → ν_e 1.885, μ_e 1.022, M_c 530.5 | ✔ (reacting mass excludes the DBU catalyst) |
| Rubber elasticity | G = νρRT, phantom ξρRT, E = 3G | units checked: mmol/g·g/mL·1000 = mol/m³ | ✔ | ✔ |
| RAFT (MMA/CPDB, p=0.8) | [M]:[CTA] 221.077, DP 176.862, M̄n 17,928.22 | same | independent arithmetic | exact |
| ROP (ε-CL/BnOH, p=0.9) | DP 89.9968, M̄n 10,380.74 | same | | exact |
| Copolymer drift | Skeist integration vs Meyer–Lowry closed form, 3 cases | X recovered = 0.600000 / 0.800000 / 0.900000 | | ✔ |
| Byproduct conservation | polyester p=0.6 | water 0.119998 mol, 2.16177 g | 0.6·2·n_adipic | exact |
| Residuals, staged dual cure | TMPTA+PETMP thiol–Michael (thiol:acrylate 0.5, p=1) → radical p=0.5 | acrylate remaining 0.25, thiol 0 | (E−T)·0.5/E = 0.25 | exact |
| Generated-group reuse | epoxy–thiol (produces OH) → NCO+OH stage 2 | ledger **withheld** with a reason | — | ✔ correct refusal |
| Cyclotrimerization | α_c = 1/(2(f_w−1)) | code and doc agree; dicyanate → 0.5 | literature value | ✔ (desk check) |

**Conversion basis:** the stated conversion refers to the limiting population by default (`conversionOf`). Group balance p_A·eq_A = p_B·eq_B is respected in all cases above.

**Mass denominators:**
- residuals and ν_e use the reacting mass, after byproduct loss for strands (documented);
- catalysts, solvents and retained liquids are excluded.

This was verified with the DBU example above.

### 2.2 Findings

#### N-1 (Low) — post-gel iteration stops silently near the gel point

- **Reproduction:** `wp6-network.audit.test.ts`, "post-gel …": A₂+B₄ at p = p_c(1+δ).
- **Expected:** the gel fraction follows the closed form down to δ → 0 (7.4641e-6 at δ=1e-6; 7.4641e-8 at δ=1e-8). Otherwise the result is flagged as not converged.
- **Observed:**

  | δ | Engine gel fraction | Exact | Engine ν_e |
  |---|---|---|---|
  | 1e-4 | 7.4614e-4 | 7.4613e-4 | ✔ |
  | 1e-6 | 8.6323e-6 | 7.4641e-6 | +16 %; ν_e +55 % |
  | 1e-8 | 3.7695e-6 | 7.4641e-8 | **50×**; ν_e 1e5× |

  Each call takes ~180 ms when the 2,000,000-iteration cap is hit. No convergence flag is returned.
- **Source:** `src/engine/network.ts:122-132` (`fixedPoint`: linear convergence from 0, with the step-size stopping rule `|Δ| < 1e-13` and a cap).
- **Impact:** the magnitudes are physically negligible (gel fraction < 1e-5). However, the brief requires correct numerical convergence near gelation, and the engine reports non-converged values as results.
- **Recommendation:**
  - solve the scalar equation by a bracketed root finder (bisection or Brent on (0, 1) after factoring out the trivial root);
  - or return `converged: false` and display "≈ 0, too close to the gel point".
- **Regression test:** compare with the closed form at δ ∈ {1e-2 … 1e-10} with a relative tolerance of 1e-6, and require < 10 ms per call.

#### N-2 (Medium) — false "no reaction can occur" in a sequential dual cure

- **Reproduction:** `wp6-stages.audit.test.ts`, "generated-group reuse":
  - stage 1: DGEBA + PETMP epoxy–thiol (produces β-hydroxyl);
  - stage 2: HDI with an isocyanate–polyol model.
- **Expected:** stage 2 states that its OH population is generated by stage 1 and cannot be quantified by this model (as the ledger does).
- **Observed:** the stage-2 subsystem warns **"No OH groups are present: no Isocyanate–polyol (polyurethane) reaction can occur."** and reports eqB = 0. This is scientifically false: the β-hydroxyls generated in stage 1 react with NCO, which is the basis of real epoxy–thiol/urethane dual cures. The ledger correctly withholds the result.
- **Source:** `src/engine/analysis.ts:185`, which ignores the `produces` of earlier stages.
- **Recommendation:** when an earlier stage `produces` a group on this reaction's sides, replace the warning with "Uses groups generated in stage n; not quantified".
- **Regression test:** the scenario above asserts that the warning is absent and an explicit "generated population" note is present.

#### N-3 (Medium) — shared population counted twice by simultaneous subsystems

- **Reproduction:** `wp6-stages.audit.test.ts`, "shared population". TMPTA's acrylate is in thiol–Michael (stage 1, p=1, thiol:acrylate 0.5) **and** in radical homopolymerization at the same stage 1 (p=0.9).
- **Expected:** either a coupled allocation, or a visible warning in each subsystem that the shared population makes the per-reaction residuals non-additive.
- **Observed:**
  - the thiol–Michael subsystem reports residual acrylate 3.128 mmol/g;
  - the radical subsystem independently reports residual C=C 1.012 mmol/g (90 % of **all** acrylate consumed);
  - the two are mutually inconsistent;
  - neither subsystem carries a warning; only the ledger is withheld ("Overlapping simultaneous stages…").
- **Source:** `src/engine/analysis.ts` — `analyzeReaction` and `analyzeChain` each use the full line inventory.
- **Recommendation:** propagate the ledger's "withheld" reason as a warning to every subsystem that shares the population.
- **Regression test:** the scenario above asserts a warning in both subsystems.

### 2.3 WP6 — not verified

- The Macosko–Miller A–A (silanol) post-gel against a closed form: same code path as A–B, only desk-reviewed.
- Mixtures with non-integer functionality (the engine correctly withholds ν, μ).
- The livingness estimate (Moad formula) beyond desk review.
- Mayo–Lewis against literature reactivity-ratio datasets.

---

## 3. WP7 — Theory and methods

**Evidence:**
- `src/ui/methodsLibrary.ts` (12 method cards);
- `SCIENTIFIC_METHODS.md` (261 lines);
- `src/ui/pages/Methods.tsx`;
- screenshot `ux-05-theory.png`.

### 3.1 Verified

- **Equations** for each method card were checked against the engine implementation and the analytical tests above:
  - equivalents, functionality/branching;
  - mass balance;
  - residual sites;
  - Carothers, molecule counting, Carothers–Pinner, Flory–Stockmayer;
  - Macosko–Miller and M_c,app;
  - rubber elasticity;
  - Mayo–Lewis;
  - living M̄n.

  All consistent, including the unit statements (ν in mol/kg ≙ mmol/g; ρ in kg/m³; G in Pa).
- **Worked examples**, recomputed independently:
  - DETA AHEW 103.17/5 = 20.634 g/eq ✔;
  - mass balance 10 + 6.667 → 16.667 g ✔;
  - ν_e 2.5 mmol/g → M_c 400 g/mol ✔;
  - G = 1·1000·8.314·300 = 2.494 MPa ✔;
  - DP 100 × 100 g/mol = 10,000 g/mol ✔;
  - Carothers r=1, p=0.99 → 100 ✔;
  - A₂+B₃ p_c = 0.7071 ✔.
- **Interactive examples:**
  - the Carothers slider and the Flory–Stockmayer example call the production functions (`carothersLinearXn`, `floryStockmayerAB`);
  - the FS example swaps limiting and excess branching factors when B:A < 1, but the product r·B_lim·B_ex is symmetric, so the displayed p_A,c and p_B,c are correct.
- **Explain links:** every `keys` entry used by `methodContext` exists as an item key emitted by `analysis.ts`. The context trace re-derives FS, Carothers–Pinner and M_c from the engine values without estimating missing values.

### 3.2 Findings

#### U-1 (Medium, scientific wording) — "Effective crosslink density" headline

- **Reproduction:** load the Epoxy–IPDA example and open Analysis (`ux-04-analysis.png`).
- **Expected:** a label consistent with the engine and the methods text ("Elastically active strands ν_e (ideal)"; "NOT an experimentally measured crosslink density").
- **Observed:** the headline card reads **"Effective crosslink density — active strands νₑ"**. The engine label (`analysis.ts:340`) and SCIENTIFIC_METHODS §8 explicitly say this is *not* an effective or measured crosslink density.
- **Source:** `src/ui/components/Interpretation.tsx:79`.
- **Regression test:** a UI text assertion that the headline does not contain "Effective crosslink density" unless it is qualified as "ideal".

#### W-1 (Low) — methods coverage

The Theory page has no cards for several quantities the engine reports:
- Macosko–Miller pre-gel M̄w;
- the post-gel sol-fraction formula;
- A–A homo-condensation and cyclotrimerization gel criteria;
- Skeist / Meyer–Lowry drift.

These are present in `SCIENTIFIC_METHODS.md` only by name or in short form.

#### W-2 (Low) — documentation versus phr default

`SCIENTIFIC_METHODS.md:69` says the resin basis is "user-selectable". This is true: `WorkspaceParts.tsx:12-35` provides checkboxes. The default, however, includes all reactive lines (finding S-1 in Part 1), and neither the methods text nor the phr card warns that hardeners are included by default.

**Correction to Part 1, S-1:** a UI selection exists. The finding concerns the unsafe default and the missing warning, not a missing feature.

### 3.3 WP7 — not verified

- Bibliographic references: still blocked (doi.org, Crossref and PMC are not reachable from this environment).
- Readability of the equations at small zoom levels and with screen readers.

---

## 4. UX assessment (automated; not a usability study)

**Evidence:** `evidence/ux-screens.mjs` and `ux-*.png` (1366×768, fresh profile, candidate web build); console errors: none.

**Strengths:**
- clear information architecture: Workspace / Materials / Theory / Settings, and per-formulation Recipe / Analysis / Weigh / Series;
- a reaction-side builder (Side A · Epoxide, Side B · N–H) that makes stoichiometry visible;
- ideal-theory labelling and "Explain" links next to each gel-point result;
- a visible save state;
- a 2,042-record library stays fast (Part 1).

**Findings:**
- **U-1** (above): the headline wording.
- **U-2 (Low–Medium): false precision.**
  - The *Total batch mass* field shows `12.37370828302768` (16 significant digits) whenever no batch target is set (`ux-03-epoxy.png`; `src/ui/pages/Workspace.tsx:437` passes the raw total).
  - The bill of materials rounds correctly to 4 decimals.
  - The primary input suggests sub-picogram precision.
  - Regression test: the displayed value respects the decimal setting.
- **U-3 (Medium, carried over): the save indicator can be wrong** (D-9). In a lab tool the save indicator is a trust signal, and here it was wrong in a recovery scenario.
- **U-4 (Low): no warning on dangerous defaults.**
  - The phr basis (S-1) and the "solvent" role for non-volatile liquids (M-1) silently decide scientific meaning.
  - A one-line inline notice at the point of entry would remove both risks without adding complexity.

**Not verified:** real-user task success, learnability, accessibility with assistive technology, and laboratory use (gloves, tablets). These need human studies.

## 5. Software architecture assessment

**Strengths:**
- **Clean separation:** `src/engine` is pure TypeScript with no UI imports (verified by grep). It is testable headless, which made this audit possible.
- **Small dependency surface:** all packages are build-time `devDependencies`, and nothing runs at runtime beyond the bundle.
- **Clean type checking:** `tsc --noEmit` passes at 7384e5d.
- **Defensive science:** models carry status, assumptions and limitations. The ledger refuses rather than guesses on ambiguous allocations.
- **Main-process file logic** is isolated in `workspace.cjs`, which is injectable (clock, folder), so it is unit-testable.

**Weaknesses:**
- **A-2 (Medium, maintainability):**
  - Very large UI modules: `Workspace.tsx` 1,190 lines, `FormulationTable.tsx` 1,093, `Home.tsx` 778.
  - **68 source lines longer than 300 characters**, including the data-safety code (`workspace.cjs`, `store.tsx` `selectWorkspace`/`returnToLocalStorage`).
  - Dense one-line code in the safety-critical path hides defects like D-9 from review.
- **A-3 (Medium, design):** save status is derived from React state identity (`[db]` effect) instead of an explicit save transaction (generation counter, last-saved hash). D-9 is a direct consequence, and similar false states can recur.
- **A-4 (Low):** two storage back-ends (localStorage and live file) with different recovery semantics:
  - the file path keeps daily backups and conflict detection;
  - the local path has one `.corrupt` slot and auto-overwrites (D-6).

  A single storage abstraction with shared recovery rules would close this gap.
- **A-5 (Low):** test coverage is broad (261 tests). However, the regressions found here were not covered:
  - CSV `ewBasis`;
  - same-reference `setDb`;
  - stale locks;
  - hard-link-less volumes;
  - near-gel convergence;
  - shared-population warnings.

  Each finding above lists the test to add.

---

## 6. Consolidated findings (Parts 1 and 2)

| Id | Severity | Area | One-line summary |
|---|---|---|---|
| R-1 / D-9 | **Blocking** | Release / data integrity | CI fails; save indicator stays "Not saved" after a successful recovery copy (same-reference `setDb`) |
| S-1 | High | WP1 | Default phr basis includes the hardener (24 phr IPDA → 31.58 g) |
| S-2 | High | WP1 | *solved* while a constraint is violated (absolute global tolerance) |
| D-1 | High | WP2 | CSV round trip drops `ewBasis` and others: +39 % hardener |
| M-1 | High | WP3 | Non-volatile liquids labelled volatile solvent / VOC |
| D-6 | High | WP5 | Newer-schema local data replaced by an empty DB; single overwritable copy |
| S-3 | Medium | WP2 | Impossible purity, solids or DoF still give *solved* |
| D-2 | Medium | WP2 | Duplicate chemical ids accepted |
| D-3 | Medium | WP2/5 | 10k-record library exceeds web storage quota |
| A-1 | Medium | WP4 | AHEW conflicting with group counts is silent |
| D-4 | Medium | WP5 | Stale lock blocks all saves after a crash |
| D-5 | Medium | WP5 | No hard links → create fails and daily save fails (simulated) |
| D-7 | Medium | WP5 | Corrupt store near quota → blank page |
| N-2 | Medium | WP6 | False "No OH groups present" in a sequential dual cure |
| N-3 | Medium | WP6 | Shared population: inconsistent residuals, no warning |
| U-1 | Medium | WP7/UX | "Effective crosslink density" headline |
| A-2, A-3 | Medium | Architecture | Very large or dense modules; save status by object identity |
| N-1 | Low | WP6 | Silent non-convergence within 1 ppm of p_c |
| S-4, L-1…L-5, W-1, W-2, U-2, U-4, A-4, A-5 | Low | various | see sections |

## 7. Requalification checklist (recommended, not implemented)

1. Fix D-9, then re-run CI on a new commit and verify that an installer artifact exists for that exact commit.
2. Fix or explicitly gate S-1, S-2, D-1, M-1 and D-6. Each needs the regression test listed with it.
3. Re-audit the new candidate with the scripts in `evidence/`; they are designed to be re-run unchanged.
4. Verify the references (DOIs) in an environment with access to doi.org or Crossref.

## Evidence added in Part 2 (SHA-256)

| File | SHA-256 |
|---|---|
| `wp5-workspace.audit.test.ts` | d5e609e525248c78a4adf4a256fdda4f3b640433cdafdbecd6bf4a676d5c5395 |
| `wp5-local-recovery.mjs` | f5a874c9da9f4a1cbba15d507d691310921bcddbdc49f14f9595aaa43fcad0df |
| `wp5-xss.audit.test.ts` | c2347cb0f89f7914a99c9683ce1ce5c6eaf17c4d95a4f0987bcddd35525bed2d |
| `wp5-future-schema.png` | 99c51a2cc602b0095f2b1695f50013e9de95a3b901a557da204d9ae5e6eaad09 |
| `wp5-corrupt-large.png` | 5f3db094de70cd8e0931cae55eeae34e5038a42848a2a8ad6ac1b351a946bee8 |
| `wp6-network.audit.test.ts` | 3c8d1d57ae762b097fc6186e54d2767ae71d40b1ea60968acfb39848df6c8b3a |
| `wp6-stages.audit.test.ts` | 7d76acfa64a19293cd4c08bb496846ea4b3ce44f5b227a462d837a0febdb3082 |
| `ux-screens.mjs` | 1034f281b69a9593430756188add74299fdcbb7112a7f3af5e3c5e6e8f9d245c |
| `ux-01-workspace.png` | 4d54ad9f3d7fda51bdce432214a2127c8052784a1f5bd21edb06cef49c8142d7 |
| `ux-03-epoxy.png` | 8268e7f4238a15f6f5cf7c4dde32f3958ef0a3220a994ab0dee82edc22936a76 |
| `ux-04-analysis.png` | 37e0892194244798a9d4253b4e16ffb09b1b8d5322533e7ce49b2ab76c5bd905 |
| `ux-04-weigh.png` | da54baacec3a6015f5f02ada5f744b9f6bfc1b8fdbf038dde0be5cc5dd3f9061 |
| `ux-04-series.png` | cc7eda706c612ba27a23af1f091eb310711fdc04e91ce67921f5a52831cde943 |
| `ux-05-materials.png` | 098856e0baf8d806ed8c0271b90506a296b7741cb72813fa0af46ab50d4fc2c8 |
| `ux-05-theory.png` | b7ff8e9a3e3b32d366fd7c8fc2955ea9fb16ccb329844c03bd13543cd46c9f06 |
| `ux-05-settings.png` | a68da5315d70869df1c71d077d3b5419d247fa254f8875a58d1646c391d0895e |

**How to re-run:**
1. Check out 7384e5d in a separate worktree and run `npm ci`.
2. Copy `evidence/*.ts` and `evidence/*.mjs` into an `audit/` folder of that worktree.
3. Run the tests with `npx vitest run --config /dev/null audit/<file>`.
4. Run the `.mjs` scripts with `node audit/<file>` after `npm run build`, from the worktree root, with Playwright available.

The scripts write screenshots to the parent folder.
