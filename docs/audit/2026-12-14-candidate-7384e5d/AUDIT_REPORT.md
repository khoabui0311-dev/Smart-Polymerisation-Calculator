# PolyLab AI — Independent Audit and Release Qualification (WP1–WP4 and release gate)

**Date:** 2026-12-14
**Scope note:** The brief was received twice, truncated both times:
- the first copy ended inside WP2;
- the second copy ends inside WP4's mandatory amine investigation ("Use DETA, TREN,").

WP1–WP4 are covered as far as received. Any later work packages, and the rest of the amine instruction, were never received and are **not covered**.

Production code, branches and releases were not changed. The candidate head was re-checked before the second round and is still 7384e5d. All audit code lives outside the repository's branches (see Evidence).

## 0. Verdict

> **Update:** Part 2 (`AUDIT_REPORT_WP5-7.md`) completes WP5–WP7 and the UX and architecture assessments. It contains the consolidated final verdict: **not qualified**. The root cause of R-1 was identified there (D-9).
>
> **Correction to S-1:** a resin-line selector exists in the UI (`WorkspaceParts.tsx`). The finding concerns the unsafe default and the missing warning.


**Candidate 7384e5d is NOT qualified for release.**

1. **Blocking (release gate).** The candidate's own CI run 49386246421 **failed**, and no Windows installer was produced for this commit. The failure reproduces deterministically on Linux (R-1).
2. **High (scientific meaning).** The default phr basis counts the epoxy hardener as "resin". Entering "IPDA 24 phr" gives 31.58 g per 100 g DGEBA, not the 24 g of the epoxy-industry convention. No warning is shown (S-1).
3. **High (solver integrity).** The solver can return *solved* while a stated constraint is violated by up to ≥1 %. This happens for small ingredients inside large batches, and at µg scale (S-2).
4. **Medium (input validation).** Physically impossible material properties give a *solved* recipe:
   - purity 150 % and solids 150 % produce only a warning;
   - degree of functionalization 150 % produces **no diagnostic at all** (S-3).

5. **High (data integrity, WP2).** The CSV export and re-import of materials silently drops or alters scientifically relevant fields (D-1):
   - an EW measured on the *active* basis comes back as *as-supplied*, which changes the hardener demand by **+39 %**;
   - the grade link, the degree of functionalization, the volatility flags and the material kind are lost;
   - no warning is shown.
6. **High (scientific labelling, WP3).** A non-volatile ionic liquid entered with role "solvent" is reported as "Solvent / volatile carrier" and counted in "Volatile content" (961 g/L) (M-1):
   - the chemical's own `volatile: false` is overridden by the role;
   - this holds unless the user also sets a processing fate.

   A removed non-volatile porogen (NaCl) is labelled the same way.
7. **Medium (data integrity).**
   - A database whose library holds duplicate chemical ids loads and saves without any error (D-2).
   - A library of about 10,000 records (6.2 MB) exceeds the browser storage quota of the web build (D-3).

The core arithmetic, by contrast, is correct. Independent reference calculations match, the industrial conversion constants are accurate to <1e-4, and 3000 random constraint sets gave residuals ≤1e-14 whenever *solved* was returned.

The WP4 reaction library is also careful:
- DETA and TREN functionalities are correct in all 9 amine chemistries;
- the masses match independent arithmetic to 1e-16;
- the Flory–Stockmayer gel points match the closed form exactly;
- condensation byproducts follow correct stoichiometry and close the mass balance.

## 1. Candidate identity (frozen)

| Item | Value |
|---|---|
| Candidate branch | `chatgpt/visual-2.2-hardening` |
| Candidate commit | `7384e5d372da67e71d53bea3aaf68c8613cde81b` (matches the reported hardening commit) |
| Tree | `eda8b7442f670f98c3170eb760114065bb971c2b` |
| Ancestry | `f0cb36e` (2.2) is an ancestor, with 10 commits since it. `main` (`f6a132c`) is **not** an ancestor; merge-base `a81240d`. |
| Audit worktree | Detached and clean at the commit above; `npm ci` |

Other heads at audit time:
- `chatgpt/visual-wp4-wp5` = f0cb36e;
- `chatgpt/visual-2.1-release` = de9c7c1;
- `main` = f6a132c.

## 2. CI and artifact verification

| Run | Commit | Result | Unit tests (from log) | Installer artifact |
|---|---|---|---|---|
| 49373505976 (2.1) | de9c7c1 | success | **227 passed** (20 files) ✔ claim | present |
| 49383895507 (2.2) | f0cb36e | success | **254 passed** (23 files) ✔ claim | present |
| 49386246421 (hardening) | 7384e5d | **FAILURE** (Windows job) | **261 passed** (24 files) ✔ claim | **absent** |

Local re-run on the frozen tree: `tsc` passes and vitest gives **261/261**.

The test-count claims are therefore true. The claim that the hardening commit is validated on Windows is **false**: its own CI fails.

### R-1 (Blocking): desktop smoke test fails deterministically

- **Where:** `e2e/desktop.e2e.mjs`, step "live file workspace …", the wait at line 250. After **Save recovery copy…** into a new folder, the test waits for the save indicator to read "Saved to workspace".
- **Windows CI:** timeout at this wait.
- **Linux reproduction:** `electron-builder --dir` + `xvfb-run node e2e/desktop.e2e.mjs`. Steps 1–11 pass, then the same timeout. **It is not a Windows-only flake.**
- **Probe:** a throwaway copy of the script, deleted afterwards. 4 s after the recovery save:
  - the recovery file `recovered/polylab-workspace.json` exists and holds the edits (the preceding assertion passed);
  - the workspace location shows the recovered file;
  - **but the save indicator reads "Not saved".**
- **Interpretation:** either the save-state machine is not reset or completed after a recovery save, or the test expectation is wrong. As observed, the user-facing state is wrong (false "Not saved"). This errs on the safe side for data loss, but it is misleading, and it blocks the release pipeline.
- **Not verified:**
  - whether a subsequent edit returns the indicator to "Saved";
  - whether the later steps of the script would pass.

## 3. WP1 — Formulation targets and solver

The solver is in `src/engine/solver.ts` + `src/engine/linalg.ts`:
- each value or ratio target becomes one linear row;
- incremental elimination with row normalisation;
- redundancy is decided by `rhsTol = 1e-8·(1 + max_i |b_i| / max|A_i|)`.

### Verified correct

- **Reference cases**, computed independently from atomic weights, all agree within 1e-3 relative (limited only by the atomic-weight table):
  - HDI + BDO, NCO:OH = 1, 10 g;
  - DGEBA 10 g + IPDA at N–H:epoxide 0.9, at 100 % and at 95 % purity;
  - 20 wt % in a 50 g batch.
- **3000 random constraint sets** (DGEBA/IPDA; mass, wt %, mole, equivalent and ratio targets) gave:

  | Status | Count |
  |---|---|
  | solved | 369 |
  | underdetermined | 1033 |
  | contradictory | 968 |
  | invalid | 480 |
  | impossible | 150 |

  Every *solved* case has a worst relative residual of **1.0e-14**, with all masses finite and ≥ 0.
- **Near-parallel constraints** (ε from 1e-3 to 1e-13) are solved with tiny residuals.
- **Edge values handled:**
  - wt % 0 → solved, with a zero-amount warning;
  - wt % 100 → solved, with a zero-amount warning;
  - wt % 101 → invalid;
  - wt % summing to 120 → contradictory;
  - negative, NaN, ∞ or 0 batch → invalid;
  - purity 0 → invalid.

### S-2 (High): *solved* with a violated constraint (absolute, global redundancy tolerance)

- **Mechanism:** a dependent row is treated as redundant if its reduced rhs is ≤ `rhsTol`. That tolerance is set by the **largest** normalised rhs in the system, usually the batch size. It is not relative to the row in question.
- **No post-solve residual check exists**, so nothing catches the violation afterwards.
- **Evidence:**
  - A 50 mg ingredient fixed by mass **and** by moles, with the two values inconsistent, is reported *solved* without warning up to these relative conflicts:

    | Batch | Largest conflict accepted as *solved* |
    |---|---|
    | 10 g | 1e-7 |
    | 1 kg | 1e-5 |
    | 1000 kg | **≥ 1 %** (residual 9.9e-3 on the violated row) |

  - Two conflicting fixed masses on the same line are accepted as *solved* up to **1 %** at 1e-9…1e-6 g scale, and up to 1e-6 at 1 mg.
- **Impact:** a production-scale recipe can silently fail to honour a catalyst, initiator or additive target. Which value wins depends on row order.
- **Recommendation (not implemented):**
  - make the redundancy test row-relative;
  - add an a-posteriori residual check on every input row before returning *solved*.

### S-1 (High): phr basis meaning — "resin" includes the curing agent by default

- **Code:** `coefficients.ts:280`. When `resinLineIds` is unset, the resin basis = **all reactive and polymer lines**.
- **Test:** DGEBA 100 g, IPDA 24 phr, additive 10 phr.

  | Setting | Result (DGEBA / IPDA / additive) |
  |---|---|
  | Default | 100 / **31.58** / **13.16** g, status *solved*, only purity notes |
  | `resinLineIds = [DGEBA]` | 100 / 24 / 10 g |

- **Why it matters:** in epoxy practice, "phr" of a hardener or additive means parts per hundred parts of **epoxy resin**. The default definition is internally consistent but differs from that convention by 32 % here.
- **Self-reference:** a target whose numerator is part of its own denominator ("IPDA phr of a basis containing IPDA") is mathematically a wt %, not a phr. Nothing in the results flags this.
- **Recommendation:**
  - for epoxy/amine systems, default the resin basis to the resin side;
  - or block or warn on phr targets for lines that are inside their own basis;
  - and show the basis membership next to every phr value.
- **Not verified:** how clearly the UI shows the basis membership.

### WP1 items not completed

- Batch rescaling and locked ingredients through the UI (`FormulationTable` `editTotal`).
- Mass-unit display (mg/kg).
- Group-to-group composition ratios (IPN share).
- Whether editing a target type in the UI silently changes its basis.

These are **not verified** in this audit.

## 4. WP2 — Chemical and material library (as far as the brief was received)

### Verified correct

- **Industrial conversions** (`groups.ts` `industrial`):
  - `56100` vs 1000·M(KOH) = 56105.3 → relative error −9.5e-5;
  - `4202` vs 100·M(NCO) = 4201.7 → relative error +7.1e-5.

  Both are acceptable. These are the OH-value, acid-value and amine-value → EW conversions, and the %NCO → EW conversion.
- **Mn takes precedence over Mw** when set, as documented. Example: setting Mn = 500 on DGEBA changes the IPDA demand from 2.501 → 1.703 g, which is consistent.
- **EW basis:**
  - EW on the as-supplied basis ignores purity, which is correct for supplier EEW: 190 g/eq gives 2.241 g IPDA with or without 90 % purity;
  - the `active` basis applies purity: 2.017 g.
- **Chemical vs reactive-site functionality:**
  - a primary amine group counts 2 N–H;
  - AHEW and group-based demand agree (IPDA AHEW 42.6 vs 170.3/4 = 42.57);
  - tertiary amines are excluded;
  - the hydrazide is counted as a single site.
- **Amine value warning:** amine value is explicitly *not* accepted as AHEW, and the UI hint warns about this.
- **Built-in library:** 42 built-in entries, all with valid Mw and non-negative counts and EWs.

### S-3 (Medium): impossible material properties still give *solved*

| Input | Result |
|---|---|
| Purity 150 % | *solved*, warning only (`line-issue` is always severity `warning`, `solver.ts:270`) |
| Solids content 150 % | *solved*, warning only |
| **Degree of functionalization 150 %** | *solved*, **no diagnostic**; hardener 2.50 → 3.75 g |
| Purity −10 %, DoF −20 % | caught as *impossible* (negative amount) — but only by accident of the sign |

The UI `NumberField`s have `min={0}` but no maximum.

### S-4 (Low): invalid equivalent weights silently ignored

- A negative or zero EW, or a negative AHEW, is **silently ignored**. The engine falls back to the group count with no message.
- `industrial.ewFromKohValue(0)` returns ∞, and negative inputs give negative EWs (no guard in the helper).
- Callers in the UI may guard these values; that was not verified.

### Not received / not audited

- Commercial grades and mixtures beyond EW/solids.
- Material lots (`materialLots.ts`).
- Everything after "NCO percentage" in the brief.

### Minor

A chemical object without a `groups` array crashes `computeLineCoefficients` (TypeError) instead of reporting an error. The import schema requires `groups`, so this is reachable only through programmatic use.

## 4b. WP2 (extended) — purity, stock solutions, lots, import/export, scale

### Verified

- **Purity and solids are applied once.** `activeFraction = materialFraction × solids × purity`.
  - An as-supplied EW or AHEW uses `materialFraction` only.
  - An `active`-basis EW uses `activeFraction`.

  No double correction was found in the code paths reviewed (`coefficients.ts` `groupEq`/`sideEq`) or in tests.
- **Unknown properties produce no invented results.**
  - An unknown molar mass or group content gives `missing-property` / `invalid`, not a recipe.
  - An amine given only as AHEW, with no NH₂/NH distribution, is **refused** for the isocyanate, imine and NIPU chemistries, with a clear message.
  - It is accepted only where AHEW is meaningful (epoxy, aza-Michael).
- **New lots** (`newMaterialLot`) copy identity, but never the measured EW or purity of another batch. The grade link is explicit (`gradeId`).
- **Library performance**, measured in the web build with Chromium at 1366×768. Synthetic libraries of 142, 542 and 2042 records gave:

  | Records | Open Materials | Search |
  |---|---|---|
  | 142 | 0.13 s | ~0.1 s |
  | 542 | 0.16 s | ~0.1 s |
  | 2042 | 0.49 s | ~0.1 s |

  The grade/lot selector stays unambiguous (screenshot `scale-2000.png`).

### D-1 (High): CSV material round trip changes chemistry silently

The CSV columns are: name, abbreviation, cas, category, formula, mw, mn, density, purity, solidsContent, groups, supplier, lot, propertySource, ahew.

| Field | Before | After CSV round trip |
|---|---|---|
| `ewBasis` | `active` | dropped → as-supplied |
| `countKind` | `measured` | `nominal` |
| `gradeId` | `g1` | dropped (lot no longer linked to its grade) |
| `degreeOfFunctionalization` | 95 | dropped |
| `volatile` / `vocExempt` | false / true | dropped |
| `kind` | `oligomer` | `small_molecule` |
| `notes` | kept | dropped |

**Consequence:** IPDA for 10 g of the resin (purity 90 %, solids 80 %) is 1.613 g before and **2.241 g after** the round trip. The import reports nothing skipped.

**Recommendation (not implemented):**
- add the missing columns;
- or refuse or flag rows whose properties cannot be represented.

### D-2 (Medium): duplicate chemical ids are accepted

- `validateDatabase`/`migrate` do not check that library ids are unique.
- During the scale test, a library containing 100 duplicated ids loaded, displayed and saved with no message.
- Formulation lines that reference a duplicated `libraryId` (staleness checks, "recently used") then become ambiguous.

### D-3 (Medium): storage ceiling in the web build

- A library of 10,000 records (6.2 MB JSON) cannot be written to `localStorage`: `QuotaExceededError`.
- The brief's 10,000-record level is therefore not reachable in the web build.
- **Not verified:**
  - the desktop app with a live file workspace, which has no such quota;
  - how the app reacts when a user import crosses the quota.

### Not verified (WP2)

- Chemical revision history and formulation snapshots: reviewed only through the UI text "each formulation keeps its own copy".
- Supplier-information semantics.
- Custom functional groups.
- Full JSON backup fidelity: the schema uses `passthrough`, which suggests a lossless round trip, but this was not tested end-to-end.

## 4c. WP3 — Solvents, ionic liquids, gels, byproducts

Reference formulations (`wp3-mass.audit.test.ts`):
- polymer (PEGDA-700) with an ionic liquid, with retained water, and with acetone;
- a NaCl porogen;
- a 50 % solids dispersion;
- glycerol + adipic acid polyesterification at byproduct extents 1 and 0.8, unknown, and retained.

### Verified

- **Mass balance closes** (`accountedMass = total`) in every case.
- **Polyesterification:** 14.614 g adipic acid (0.1 mol) + 6.140 g glycerol; theoretical water 3.603 g. The independent calculation gives retained mass 17.151 g at extent 1 and 17.871 g at extent 0.8. The engine values are identical.
- **Gel mode:** with a designated retained liquid, the labels switch to:
  - "Matrix / other retained precursor mass";
  - "Designated retained liquid";
  - "Theoretical final material mass".

  The hydrogel case gives 2 g matrix + 8 g water = 10 g final material, with 5 g acetone to remove. Correct.
- **Dispersion:** 10 g at 50 % solids gives 5 g solids and 5 g carrier. Correct.
- **"Volatile content"** carries the note "not a regulatory VOC determination".

### M-1 (High): non-volatile liquids reported as volatile solvent

- **Cause:** `coefficients.ts` sets `volatileChem = fate === 'removed' || (!retainedLiquid && (line.role === 'solvent' || (chem.volatile ?? …)))`. The role "solvent" wins over the chemical's `volatile: false`.
- **Ionic liquid** (7 g, role solvent, no fate):
  - reported as "Solvent / volatile carrier mass" 7 g;
  - "Dry solids (non-volatile)" 3 g;
  - "Volatile content" **961 g/L**;
  - no diagnostic.
- **NaCl porogen** marked *removed*: counted in "Solvent / volatile carrier" and in "Volatile content" 945 g/L. It is processing-removed, not volatile.
- **The reverse case:** an ionic liquid with role "additive" and no fate is counted as 100 % "Dry solids (non-volatile)". It is non-volatile, but a liquid is reported as solids, again with no prompt to classify it.
- **Required by the brief:** the seven mass concepts must be kept distinct. The engine has the right internal categories (`processingFate`), but the defaults let "processing-removed", "volatile" and "retained liquid" collapse into "solvent".

### Lower-severity observations

- **Byproduct marked *retained*:** the 3.60 g of water stays inside "Dry solids (non-volatile)". The separate "retained" line is hidden because it equals the solids value.
- **Byproduct extent not stated:** retained mass = NaN and the line is simply omitted, with no "unknown — state the extent" item. The engine stores `removedUnknown`, but the composition section does not surface it.

## 4d. WP4 — Reaction library

- **Coverage:** 42 models. Every reaction named in the brief exists, with explicit site multipliers, byproducts, assumptions and limitations. The full table is printed by `dump-reactions.audit.test.ts`.
- Network predictions are withheld (*stoichiometry only*) where the A–B statistics do not apply:
  - epoxy–anhydride;
  - radical thiol–ene with (meth)acrylates or vinyl groups;
  - the catalog-only mechanisms.

### Mandatory amine investigation (DETA, TREN)

The partners used were:
- DGEBA;
- HDI;
- HDDA;
- a bis-cyclic carbonate;
- terephthalaldehyde;
- adipic acid;
- TMP tris-acetoacetate;
- terephthaloyl chloride.

The reference values were computed independently from atomic weights and closed-form Flory–Stockmayer theory, α_c = 1/√((f_A−1)(f_B−1)).

| Chemistry | DETA f (2 NH₂ + 1 NH) | TREN f (3 NH₂ + tert. N) | Result |
|---|---|---|---|
| Epoxy–amine (N–H) | 5 | 6 | masses exact; α_c 0.5000 / 0.4472 ✔ |
| Aza-Michael (N–H) | 5 | 6 | exact; 0.5000 / 0.4472 ✔ |
| Isocyanate–amine | 3 | 3 | exact; 0.7071 ✔ |
| NIPU (primary only) | 2 → *no gelation* | 3 | exact ✔ |
| NIPU mixed amines | 3 | 3 | exact ✔ |
| Imine (primary only) | 2 → *no gelation* | 3 | exact ✔ |
| Polyamidation | 3 | 3 | exact ✔ |
| Vinylogous urethane (primary only) | 2 (with tris-acac: 0.7071) | 3 (0.5000) | exact ✔ |
| Acyl chloride–amine | 3 | 3 | exact ✔ |

Every relative mass error is ≤ 3e-16. Carothers values were also checked by hand (DETA/epoxy f_av = 2.857, p_c = 0.700 ✔).

**A-1 (Medium): AHEW that conflicts with the declared groups is silent.**
- DETA entered with AHEW 30 (the true value is 20.6) plus the correct NH₂/NH counts.
- In the epoxy chemistry the AHEW silently wins: 56.74 g DGEBA instead of 82.49 g (−31 %), with no diagnostic.
- The Library editor shows "f from EW vs nominal" only for group EWs, not for this case.

### Chemistry review (desk review, no execution)

The following are scientifically sound:
- The site multipliers: anhydride = 2 sites in polyesterification with 0.5 water per site; boronic acid + diol = 2 H₂O; silanol 0.5 H₂O per Si–OH; radical thiol–yne = 2 thiols per alkyne; CuAAC 1:1.
- The byproducts: water, methanol, ethanol, the HCl equivalent and 2-pyridinethione (M = 111.16).
- The limitations text for:
  - acid scavenging with acyl chlorides;
  - terminal-alkyne requirements;
  - N–H reactivity ratios;
  - etherification;
  - vitrification.

Missing pathways worth stating in the interface:
- isocyanate + water → urea + CO₂ (moisture, foams);
- allophanate and biuret formation with excess NCO;
- epoxy homopolymerization by tertiary amines such as TREN's central N, which is only mentioned in limitations.

### References (NOT verified)

The DOI and bibliographic lookup could not be performed: `doi.org`, `api.crossref.org` and `pmc.ncbi.nlm.nih.gov` are blocked in this audit environment. The affected references are:
- 7 DOIs: 10.1002/pol.20210126, 10.1002/pola.28260, 10.1039/D0PY01215G, 10.1002/chem.202401728, 10.1016/j.eurpolymj.2014.03.011, 10.1002/marc.201900359, 10.1021/acsmacrolett.2c00255;
- 2 PMC links;
- the classic citations (Flory, Stockmayer, Macosko–Miller, Hoyle–Bowman, Odian, Pascault, Bielawski–Grubbs).

Per the brief, they must be treated as **unverified**.

Several entries are cited by title only, with no authors or year (CuAAC, pyridyl disulfide, acylhydrazone, click chemistry, dynamic covalent polymers). This is a weak citation form, and typical of AI-generated reference lists.

## 5. What was not done

- Work packages after WP4, and the remainder of the DETA/TREN instruction: the brief was truncated.
- Reference and DOI verification: network blocked.
- WP4 kinetics and conversion predictions, and the RAFT/ATRP/NMP/ROP/ROMP target-DP numbers: not executed (desk review only).
- Security, data-integrity and UX audits as separate packages: only R-1 touches them.
- Real Windows execution: GitHub-hosted results were used. The local reproduction ran on Linux.
- Human usability testing: none. Automated checks are not usability studies.

## Evidence

Directory: `evidence/` next to this report (SHA-256).

| File | SHA-256 |
|---|---|
| `wp1-solver.audit.test.ts` | 101cf316318fda22d8574b7e304d4d95a2c4111a264591bbfa27a4f7c38da76b |
| `wp1b-basis.audit.test.ts` | f4173d9aa4de5de6f6274aa8c551c3a86084ac40bafc69e7f81a30fd816bf1a4 |
| `wp2-library.audit.test.ts` | 6a7db64934e9110fba479a3e7062fdfab150d4d7556651cc8bc922b6b0b4874d |
| `desktop-linux.log` (Linux reproduction of R-1) | 70019db24c8e3ab28e8141acaf032d99cadda71b3f33a7aa867f57686dd6aa97 |
| `wp2-io.audit.test.ts` (D-1) | 5163e9480a71e1eb172a140c0c5c8f0eb43268cc88ff995d68bea049ed6525db |
| `wp2-scale.mjs` (D-3; run from the worktree root after `npm run build`) | 70da831f370bcf1a4765f0c319324ff17a3f5410a7047883bcebf043b391e454 |
| `wp3-mass.audit.test.ts` (M-1) | e91a72ab8831b7c045dfb90a4caa804b7b7ce6c15cb3e9aa6fb4383d269de5a8 |
| `wp4-amines.audit.test.ts` (DETA/TREN, A-1) | 9fe8b80559979bc76ebcbd859b2522f3155bf8273a0dd3e3b7cf288b7aa96d46 |
| `dump-reactions.audit.test.ts` | c19b111d635fee174153135fc6bd54c496772c9ff651cc8503415505cdf58f60 |
| `scale-100/500/2000/10000.png` | screenshots of the Materials page |

How to run the audit tests: they target candidate commit 7384e5d, not this branch. Copy a test file into an `audit/` folder of a checkout of 7384e5d, then run `npx vitest run --config /dev/null audit/<file>`.

This report is an audit record only. It is stored on `claude/great-gauss-s1vxxe`, which is based on `main` (f6a132c), not on the audited candidate. No production code was changed.
