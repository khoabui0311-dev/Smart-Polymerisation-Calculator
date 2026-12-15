# PolyLab AI — independent release requalification

| | |
|---|---|
| Candidate | `0872121580955820bb6e51342cd3b1f68be5fabc` (tree `7b504708ee05de04ef3fb28af7985999966fbdee`, branch `chatgpt/visual-2.2-security-hardening`, version `2.2.0-rc.1`) |
| Baseline of the original audit | `7384e5d372da67e71d53bea3aaf68c8613cde81b` |
| Original audit evidence | commit `c098893bc869f4eb10cec32cb5203bf5c6bf12e5`, `docs/audit/2026-12-14-candidate-7384e5d/` |
| Exact-candidate CI | run 49520991069: `preview` success, `windows` (job 152461319605) success, head SHA = candidate |
| Date | 2026-12-15 |
| Reviewer | independent automated audit (Claude Code). This is not owner acceptance. |

## Verdict

**ACCEPT, for a restricted pilot release.** This is an engineering recommendation only; the release decision belongs to the owner.

All of the following were independently verified:
- the P0 findings: R-1/D-9, S-1, S-2, D-1, M-1, D-6;
- the separately listed D-7;
- every Medium finding with a behavioural fix.

The following were also confirmed:
- the frozen candidate matches the handoff exactly;
- the exact-head Windows CI built, smoke-tested, upgraded and reinstalled the installer with the user's data kept;
- the installer hashes reproduce bit-for-bit.

Remaining items:
- one new **Low** regression (R2-1, below);
- architecture debt (A-2, A-3) that is deferred;
- documented limitations (web storage capacity, supported filesystems, power-loss guarantees, unsigned installer).

None of these produces a wrong quantity, silent data loss or a security exposure in the tested scope. R2-1 fails closed: it reports *contradictory* instead of a result.

Pilot restrictions recommended (section 7).

## 1. Identity and integrity (verified)

All of the following match the handoff (`evidence/identity.txt`):
- `git rev-parse HEAD` = `0872121…`;
- tree = `7b504708…`.
- `package-lock.json`:
  - blob `2cb6637f2ec81174bcb9d2d45a12dd899dc61dd7`;
  - SHA-256 `b6664aadb6b2647076e40e72ba27be51e1c1c1c56b5746fb8b82bc66203456dd`.
- `package.json`:
  - blob `4a71ea41d7731a8116041c0cb3ad41d19a4171dd`;
  - SHA-256 `ba75f9ee4901dbc5b0a0205ddbd4c9aedc68cbc70810288cc173af22a43ee766`.
- `7384e5d` is an ancestor; the candidate is 15 commits and 50 files ahead.
- The worktree was detached and stayed clean: 0 tracked files modified. All probes live in an untracked `audit0/` folder.

## 2. Commands executed

All commands ran in a detached worktree of each commit, with Node 22.23.5 on Linux:

```
npm ci
npx tsc --noEmit -p .                    # 0872121: pass
npx vitest run                           # 0872121: 31 files, 312/312 pass
# original 14 scripts, extracted verbatim from c098893, run on BOTH commits
npx vitest run --config /dev/null --silent=false --testTimeout 600000 audit0/<script>.audit.test.ts
npm run build && node audit0/{wp2-scale,wp5-local-recovery,ux-screens}.mjs
# new requalification probes (evidence/rq-*)
npx vitest run --config /dev/null --silent=false audit0/rq-*.audit.test.ts
node audit0/rq-ui.mjs <csvDir> <shotDir>            # NS=10000big / 10000,2000
node audit0/rq-reset-quota.mjs rq-lib-6000.csv
npx electron-builder --dir --publish never
xvfb-run -a node e2e/desktop.e2e.mjs               # 13/13 steps, 0 renderer errors
xvfb-run -a node audit0/rq-desktop-return-local.mjs
# CI artifacts (run 49520991069): download, sha256sum, 7z x, @electron/asar listPackage
```

Generated CSVs are deterministic. Recreate them with `rq-gen-csv.audit.test.ts`:
- `NS=2000,10000`;
- `NS=6000`;
- `NS=10000 PAD=200` for the "big" set.

**Runner adaptation (not a product change).** Vitest 5 hides console output from passing tests, so `--silent=false` was added. Scripts are otherwise unchanged.

## 3. Original evidence re-run (both commits)

| Script | 7384e5d | 0872121 | Difference |
|---|---|---|---|
| `wp1-solver` | pass | pass | S-2 conflicts now refused at all scales; near-parallel eps 1e-13 solves (residual 1.3e-16) |
| `wp1b-basis` | pass | pass | implicit phr with reactive lines → `invalid` `phr-basis-unconfirmed` (contract change, S-1) |
| `wp2-io` | pass | pass | full metadata round trip; IPDA 1.6134 → 1.6134 (was 2.2408) |
| `wp2-library` | pass | pass | impossible purity/solids/DoF and EW ≤ 0 → `invalid` |
| `wp3-mass` | pass | pass | M-1 fixed (below); polyester values unchanged (17.151 / 17.871) |
| `wp4-amines`, `dump-reactions` | pass | pass | **identical** (18 DETA/TREN results) |
| `wp5-workspace` | pass | **5 fail** | harness artefact, see below |
| `wp5-xss` | pass | pass | identical (0 of 15 injected fields executed) |
| `wp6-network` | pass | pass | N-1: δ = 1e-6…1e-8 now exact (P_B error ≤ 2.2e-16; was 3e-7…1e-6). All analytical passes kept |
| `wp6-stages` | pass | pass | N-2 / N-3 fixed (below) |
| `wp2-scale.mjs` | – | runs | the harness seeds `localStorage` directly, so 10k quota fails *in the harness*; the app path was tested separately (D-3) |
| `wp5-local-recovery.mjs` | – | runs | recovery screen; main key byte-identical; no blank page |
| `ux-screens.mjs` | – | runs | 0 console errors |

**`wp5-workspace` failures on 0872121.** These are not regressions.

Cause 1 — workspace preflight (D-5):
- the candidate now runs a hard-link capability probe inside `prepare()`;
- the original script mocks `fs.linkSync` and calls `prepare()` outside its try wrapper, without `finally`;
- the mock therefore stays installed and fails the next three tests.

Cause 2 — local database recovery (D-6):
- `loadDatabase` now throws `LocalDatabaseRecoveryError` instead of returning an empty database;
- this is the intended D-6 contract.

`rq-wp5-workspace-adapted.audit.test.ts` re-runs every original assertion with the mocks restored in `finally`. Result: 6/6 pass on both commits, with the safer behaviour on 0872121 (logs `rq-*-wp5-adapted.log`).

## 4. Finding-by-finding classification

Each row gives the expected result, the actual result and the evidence. Log names refer to `evidence/logs/`.

### Blocking / High

| Id | Class | Expected → actual (0872121) | Evidence |
|---|---|---|---|
| R-1 / D-9 / U-3 | **VERIFIED FIX** | After a recovery copy, the save indicator must read *Saved* → it reads "Saved to workspace". Exact-head CI is green. Recovery copy after an external conflict leaves the conflicted file untouched. | `rq-cand2-desktop-e2e.log` (Linux, 13/13); CI job 152461319605 (Windows, 3 smoke runs at 100/125/150 %) |
| S-1 | **VERIFIED FIX** (contract change) | Implicit phr with reactive lines → `invalid phr-basis-unconfirmed`. With the explicit DGEBA basis → 100 / 24 / 10. Self-referential basis → `phr-overlap`. Polymer-only basis → 100 / 10. All 6 templates solve. Legacy implicit-phr formulations are now refused, not reinterpreted. | `wp1b-basis`, `rq-*-rq-s1.log` |
| S-2 | **VERIFIED FIX** + new Low R2-1 | Relative conflicts ≥ 1e-7 → `contradictory` at every scale, including 1000 kg / 50 mg (previously solved with up to 1 % error). ≤ 1e-8 accepted uniformly. | `wp1-solver`, `rq-*-rq-s2-*.log`, `s2-status-*.json` |
| D-1 | **VERIFIED FIX** | CSV v2 keeps gradeId, DoF, volatile, vocExempt, kind, notes, `ewBasis`, `countKind`. Legacy CSV asks for confirmation. | `wp2-io` |
| M-1 | **VERIFIED FIX** | IL or NaCl without a fate → `invalid nonvolatile-medium-fate`. With an explicit fate: retained_liquid 7 g; removed non-volatile 6 g, no VOC. Hydrogel VOC 309.96 g/L (5 g / 16.13 mL, correct). Retained byproduct shown. | `wp3-mass` |
| D-6 | **VERIFIED FIX** | Newer schema → recovery screen; editing blocked. Main key byte-identical; no overwrite of an earlier `.corrupt` copy. | `wp5-local-recovery`, `rq-*-wp5-adapted.log`, `wp5-future-schema.png` |

### Medium

| Id | Class | Expected → actual | Evidence |
|---|---|---|---|
| D-7 | **VERIFIED FIX** | A 3 MB corrupt store near quota shows "Workspace could not be opened … No database has been replaced", not a blank page; key kept. | `wp5-local-recovery`, `wp5-corrupt-large.png` |
| S-3 | **VERIFIED FIX** | Purity/solids/DoF 150, DoF −20, purity −10 / 0 → `invalid-material-property`. | `wp2-library` |
| A-1 | **VERIFIED FIX** | AHEW in conflict with group counts → `line-issue` warning (still solves 56.736 g). | `wp4-amines` |
| D-2 | **VERIFIED FIX** | Duplicate ids are refused by validate, save, load and import. The stored bytes are kept; load fails closed with `LocalDatabaseRecoveryError`. The main process also refuses an invalid library. | `rq-*-d2.log`, `rq-*-wp5-adapted.log` |
| D-3 | **VERIFIED FIX** (transactional import) + **ACCEPTABLE LIMITATION** (web capacity) | 10k "big" import (≈ 9.5 MB CSV) → "Import failed … no materials imported"; storage and library unchanged after reload. 10k small (4.98 M chars) and 2k imports succeed and persist. Native file workspace: 10,042 records (6.7 M chars) saved, backed up, reopened and valid. | `rq-cand2-ui*.log`, `rq-d3-import-10000big.png`, `rq-cand2-native10k.log` |
| D-4 | **ACCEPTABLE LIMITATION** (mitigated) | A stale lock still blocks saving by design; the lock is never auto-removed. The message now says to keep the lock and use *Save recovery copy* in another folder, and that recovery path works (e2e). | `rq-*-wp5-adapted.log`, desktop e2e |
| D-5 | **VERIFIED FIX** (fail-closed) + **ACCEPTABLE LIMITATION** (unsupported FAT/exFAT/network) | No hard links → create/open is refused at selection with a clear "supported local disk" message; nothing written. If links fail at daily-backup time: "Daily backup could not be created; live workspace unchanged". | `rq-*-wp5-adapted.log` |
| N-1 | **VERIFIED FIX** | Near-critical roots are exact to δ = 1e-8 (gel fraction, ν, μ equal the closed form). | `wp6-network` |
| N-2 | **VERIFIED FIX** | The false "No OH groups are present" is gone. Groups generated in stage 1 → stage-2 predictions withheld, with an explanation. | `wp6-stages` |
| N-3 | **VERIFIED FIX** | A shared population in simultaneous stages → explicit overlap warning on both reactions; inconsistent residuals no longer emitted. | `wp6-stages` |
| U-1 | **VERIFIED FIX** | The headline is "Ideal elastically active strand density νₑ"; "Effective crosslink density" is absent. | `rq-cand2-ui.log`, `rq-u1-analysis.png` |
| U-2 | **VERIFIED FIX** | Total batch mass is shown as `12.3512` (was 16 significant digits). | `ux-03-epoxy.png` |
| A-2 | **OPEN** (maintainability; deferred by the owner) | Module sizes unchanged (1,190 / 1,093 / 778 lines). Lines over 300 characters (`awk 'length>300' over git ls-files src electron`) rose from 70 at 7384e5d to 85 (the original report quoted 68 by a slightly different count). | `wc -l`, `awk 'length>300'` |
| A-3 | **OPEN** (partly mitigated) | Activation, import, replacement and undo now record the save explicitly. Routine edits still derive status from the `[db]` effect. No regression observed. | code review `src/ui/store.tsx` |

### Low

| Id | Class | Note |
|---|---|---|
| S-4 | **VERIFIED FIX** | Negative or zero EW and negative AHEW → `invalid`. |
| U-4 | **VERIFIED FIX** | The dangerous defaults (phr basis, non-volatile fate) now require an explicit choice. |
| W-1 | **VERIFIED FIX** | Theory cards added: pre-gel M̄w, sol fraction, A–A self-condensation and cyclotrimerization, Skeist. All worked examples were re-derived independently: M̄w 1900 g/mol for A₂+B₂ at p = 0.9; A₃ at p = 0.75 → P = 1/3, w_sol = 1/27; p_c = 0.5 for both examples; Skeist ODE and cumulative-composition form; G = 2.494 MPa. |
| W-2 | **VERIFIED FIX** | `SCIENTIFIC_METHODS.md:69` states that a hardener is not part of the phr denominator by default. |
| L-1 | **ACCEPTABLE LIMITATION** (partly addressed) | The main process now checks the header and library identity. Full schema parity with the renderer is still open (owner scope document). |
| L-2 | **ACCEPTABLE LIMITATION** | No directory fsync and no sudden power-loss guarantee (documented). |
| L-3 | **ACCEPTABLE LIMITATION** | Daily snapshots are not pruned (documented; ≤ 100 MB each). |
| L-4 | **VERIFIED FIX** | `app://` responses carry a strict CSP: `script-src 'self'`, no `unsafe-eval`, `default-src 'none'`, `frame-ancestors 'none'`. A blank print child has no `polylabFiles` bridge, and its own window-open handler denies further windows (e2e step 3, Linux and Windows). Remaining limitation: CSP keeps `style-src 'unsafe-inline'`. |
| L-5 | **ACCEPTABLE LIMITATION** | DevTools remain in the View menu (documented). |
| A-4 | **ACCEPTABLE LIMITATION** | Both back-ends now fail closed with preserved bytes; a unified storage service is deferred. |
| A-5 | **VERIFIED FIX** | 261 → 312 tests. Regression tests now exist for `ewBasis`, phr confirmation, S-2, M-1, D-2/D-3, D-4/D-5, N-1/N-3. |

### Failure paths and undo (handoff items)

| Item | Result |
|---|---|
| Return to local mode when the previous local DB is unreadable (corrupt or schema 99) | **Pass.** "Could not switch: LocalDatabaseRecoveryError …". The app stays in file mode. The local key is byte-identical, also after restart. The workspace file and location config are kept. 0 renderer errors. (`rq-cand2-return-local.log`) |
| Reset when the undo copy cannot fit in the quota | **Pass.** "Reset failed: Cannot keep the previous database safely … no data replaced"; library 6,042 before, after and after reload. (`rq-cand2-reset-quota.log`) |
| Backup → reset → restore → undo; native folder backup | **Pass** (desktop e2e, Linux and Windows) |
| Unknown or stale locks, unsupported volumes | see D-4 and D-5 |
| Upgrade 1.4.0-rc.2 → 2.2.0-rc.1, uninstall, reinstall | **Pass in CI.** The marker formulation survives the upgrade and still calculates; uninstall keeps the data folder; reinstall works (`ci-windows-152461319605-excerpt.log`). Not re-executed by this reviewer: no Windows host is available. |

## 5. New findings

### R2-1 (Low, new regression, fails closed): false *contradictory* on a zero-forced line

**Reproduction:** `evidence/rq-s2-regression.audit.test.ts`. The case is deterministic: case 290 of the original wp1 random generator.

**Formulation:**
- lines DGEBA, IPDA, DGEBA;
- total 64.825 g;
- IPDA : DGEBA₂ = 1.22928 by moles;
- the degenerate self-ratio DGEBA₁ : DGEBA₁ = 1.629 by mass, which forces m₁ = 0.

**Results:**

| | Result |
|---|---|
| Independent reference | [0, 24.6849, 40.1402] g |
| 7384e5d | `solved` [0, 24.6849, 40.1402] (matches the reference) |
| 0872121 | `contradictory`, `constraint-residual` |

**Mechanism:**
- The new scale-invariant residual divides a row's residual by its own largest term.
- When the only term in the row is a roundoff residue (about 1e-17 g) on a line forced to zero, the relative residual is about 1.

**Impact and scope:**
- It refuses a consistent recipe; it never returns wrong masses.
- In 3,000 random sets it is the only status flip (5 occurrences of one case, generator period ≈ 621).
- Plain zero-ratio and wt% 0 cases still solve (`rq-*-rq-s2-zero.log`).

**Suggested fix (for the owner, not implemented here):**
- add an absolute floor to the scale when every term is below, for example, 1e-12 × batch mass; or
- snap near-zero masses to 0 before the residual check.

### Observations (no classification required)

- **D-2 upgrade path.** A database written by an earlier version that contains duplicate ids now opens the recovery screen instead of loading. The bytes are preserved, which is safe, but the user has no in-app repair. The 1.4.0-rc.2 → 2.2.0-rc.1 CI upgrade passed with a normal database.
- **`app-update.yml`** (GitHub provider) is packaged by electron-builder default. The main process has no `autoUpdater` or `electron-updater` code, so it is inert. Removing it would avoid confusion.
- **Outbound connections during the desktop e2e on Linux.** The sandbox proxy refused 6 connection attempts to `redirector.gvt1.com` (a Chromium component and update host). A 25-second idle launch of the packaged app produced none. The renderer offline filter test passed. The origin was not attributed: Playwright-driven launch vs app. It should be checked on Windows with a network monitor during the pilot.

## 6. Build, packaging and security

**Installers.**
- Independently re-hashed from CI artifact 16869568933. The ZIP SHA-256 `f3714790…f2c` matches GitHub's digest.

| File | SHA-256 |
|---|---|
| `PolyLab-AI-Setup-2.2.0-rc.1.exe` | `e8b1f1b9a26f1034f021b9074cdfbbba9fab72728f6e62e8780267c205e449fc` |
| `PolyLab-AI-2.2.0-rc.1-portable.exe` | `2b70cd6ab1c241066628b794f66fa9443842cb187374fc6aaa2c20a935010e8b` |

- Both equal `SHA256SUMS.txt` and the CI log.

**`app.asar`.**
- Extracted from the NSIS installer's `app-64.7z`. SHA-256 `60457776c9f59b2712f11be06f381d48b7a718e12af242cb44be4b3ca34882d2`.
- It contains 14 entries and **no `node_modules`**:
  - `build/icon.*`;
  - `dist/index.html` and favicon;
  - two hashed bundles;
  - `electron/{main,preload,workspace}.cjs`;
  - a stripped `package.json` with no dependencies.
- Comparison with sources and the Linux build:
  - the three `electron/*.cjs` files equal the candidate source after CRLF→LF;
  - the JS and CSS bundles are byte-identical to the Linux build of the same commit (reproducible);
  - `index.html` differs by 1 byte (line ending).
- The file list is identical to the Linux `app.asar`.

**npm advisories (artifact 16869387055).**
- ZIP SHA-256 `d756a2a2…a400` and `npm-audit-full.json` SHA-256 `ee69d7e3…7c84` match the handoff.
- Totals: 0 critical, 0 high, 11 moderate.
- Root advisories:
  - GHSA-c6wh-w8c3-cv3g on glob ≤ 14.0.5;
  - GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4 on minimatch 7–11.
- All 11 propagate only through `electron-builder` 26.18.0 and its tooling: asar, universal, app-builder-lib, dmg-builder, squirrel-windows, electron-winstaller, rimraf, temp.
- `npm audit --omit=dev` reports 0. The candidate has no runtime `dependencies`.
- Assessment: **build-time only; no runtime exposure** in the shipped `app.asar`. Residual risk is limited to the build machine processing untrusted glob patterns, which the project does not do.

**Electron.**
- Version 45.7.0 (artifact `electron-version.txt`), which is the current npm `latest` (published 2026-12-09).
- Chromium CVE applicability could not be checked: the electron/electron advisory API is outside this session's GitHub scope. **NOT TESTED.**

**Code signing.**
- None ("no code signing certificate configured" in the CI log).
- The installer and portable exe are **unsigned**: SmartScreen warnings are expected, and there is no publisher authenticity.

**Hardening (desktop e2e, Linux and Windows):**
- no Node.js access in the page;
- CSP enforced;
- print child isolated;
- internet requests refused.

## 7. Release recommendation and pilot restrictions

**Recommendation:**
- the candidate is technically suitable for a **restricted pilot** release of 2.2.0-rc.1;
- the owner should accept the residual risks below explicitly;
- this report does not imply that acceptance.

**Pilot restrictions:**

1. **Desktop (Windows) with a live file workspace** on a local NTFS disk is the supported mode for large libraries.
   - The web/local-storage mode has no guaranteed 10,000-record capacity: ≈ 5 M characters; imports beyond it are refused transactionally.
   - FAT/exFAT, network and cloud-sync folders are unsupported.
2. **Unsigned installer.** Distribute only through a trusted channel with the SHA-256 values above. Users must verify the hash.
3. **No guarantee against sudden power loss.** Keep regular full JSON backups. Daily snapshots are not pruned, so monitor disk use.
4. Treat a *contradictory* result on recipes that force a line to zero as possibly spurious (R2-1). Remove the degenerate constraint and re-solve.
5. Legacy recipes that used implicit phr with reactive materials must have their resin/rubber basis confirmed.
6. No human usability study has been performed. The UX evidence is automated: screenshots, e2e, axe in CI.
7. Fix R2-1 and add an in-app path for duplicate-id databases before a general (non-pilot) release; then address A-2/A-3.

## 8. Not tested / limits of this review

- The Windows install, upgrade and uninstall were not re-executed by the reviewer (no Windows host). CI evidence was inspected; the artifacts were re-hashed and unpacked.
- Chromium/Electron CVE applicability (see section 6).
- Bibliographic references: doi.org, Crossref and PMC are blocked from this environment. The owner's reference table (`docs/audit-remediation-final-scope.md`) was not independently verified.
- Screen readers and real-user task success (no human study).
- Behaviour on actual FAT/exFAT and network volumes. Only the failure mode was simulated, by mocking `fs.linkSync`.
- The 1-hour+ long-run stability of the live workspace.

## 9. Evidence index

The SHA-256 of every evidence file is in `evidence/SHA256SUMS.txt`.

| Path | Contents |
|---|---|
| `evidence/identity.txt` | candidate identity and blobs |
| `evidence/rq-*.ts`, `evidence/rq-*.mjs` | requalification probes (run from a worktree root; they import `../src`) |
| `evidence/logs/rq-cand-*.log` | 7384e5d outputs |
| `evidence/logs/rq-cand2-*.log` | 0872121 outputs |
| `evidence/logs/ci-windows-152461319605-excerpt.log` | upgrade, persistence and checksum steps from the exact-head Windows job |
| `evidence/s2-status-*.json` | per-case status of 3,000 random solver sets on both commits |
| `evidence/ci-artifact-hashes.txt` | re-hash of the CI artifacts, extracted installers and `app.asar` |
| `evidence/asar-list.txt` | packaged file list |
| `evidence/npm-advisory-summary.json` | advisory paths |
| `evidence/screenshots/` | D-3, U-1, U-2, D-6, D-7 |

The original 14 scripts are unchanged at `c098893:docs/audit/2026-12-14-candidate-7384e5d/evidence/`.
