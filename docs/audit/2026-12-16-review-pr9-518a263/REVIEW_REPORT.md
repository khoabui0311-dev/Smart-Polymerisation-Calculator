# Independent review R1 — PR #9 `[BRANDING-QUAL-01]`

| | |
|---|---|
| Candidate | `518a263db28a6ab3a7670791d4fe38eaf9adfae6`, tree `04dce3b51576994abdd4d38ab78b76e0ce3d1449`, branch `work/branding-qual-01` |
| Parent (branding head) | `b06becbc1df779d26c148028a92e21c28589c487` (2.2.0-rc.2) |
| Audited restricted pilot | `0872121580955820bb6e51342cd3b1f68be5fabc` (2.2.0-rc.1) |
| Lockfile / manifest blobs | `eeed299447ae1c91bf346e8e20ddab53d6dfe780` / `2ecd238f35c8516f69ce34975ff2a25d17f01ded` |
| Exact-head CI | Windows desktop build, run 49803766695, job 153442375312: success |
| Queue item | #6 protocol v2, Reviewer **R1**, with the R4 migration check folded in |
| Date | 2026-12-16 |
| Reviewer | independent automated review (Claude Code). Read-only: no product code, branch, merge, tag or release was changed. |

## Verdict: **ACCEPT_SCOPE**

**Scope covered:**
- The one-line accessibility fix: header button DOM text vs accessible name.
- The 2.2.0-rc.2 branding successor it sits on: name changes, legacy profile preservation, upgrade from the audited pilot.

**Not covered:** merge, adoption, release, or replacement of the restricted pilot. Those remain owner decisions. This is not owner approval.

## 1. Delta and invariants (verified)

**Candidate vs parent b06becb.**
- 1 commit ahead, 0 behind.
- Only two files change:
  - `src/ui/App.tsx`: `{' '}` between the two visible spans;
  - `docs/BRANDING_QUAL_01.md`.

**Candidate vs audited pilot 0872121.**
- Lines changed in `src/engine`, `src/storage`, `electron/workspace.cjs`, `electron/preload.cjs` and `tests`: **0**.
- `package-lock.json`: only the two `version` fields change (rc.1 → rc.2). Dependency tree unchanged.

**Branding delta (0872121 → b06becb).** It renames:
- product name, title, window and dialog text;
- installer and shortcut names;
- print footer;
- one error message.

**Unchanged:**
- `appId` `org.polylab.desktop`;
- origin `app://polylab`;
- storage key `polylab.db.v1`;
- file `kind`;
- `polylab-workspace.json` file name;
- schema.

`main.cjs` pins `userData` and `sessionData` to `<appData>/PolyLab AI` before the single-instance lock, so a rename cannot create an empty profile.

**E2E assertions.** The branding commit made the desktop e2e *stricter*:
- `userData` and `sessionData` must equal the legacy profile;
- the button name is checked;
- `desktop-data` asserts the legacy path.

No assertion was removed, skipped or relaxed. Between parent and candidate, the e2e and axe configuration are byte-identical.

## 2. Executed tests (Linux x86_64, Node 22.23.5, Playwright 1.63.0, Chromium 158.0.8127.88)

| Command | Parent b06becb | Candidate 518a263 |
|---|---|---|
| `npm ci` (unchanged lockfile) | ok | ok |
| `npm run typecheck` | – | PASS |
| `npm test` | – | **312/312**, 31 files |
| `npm run build` | ok | PASS |
| `npm run e2e` | **FAIL**: `replace-material dialog: serious label-content-name-mismatch` on the header button | **PASS**: 33 steps, 0 browser errors, 0 axe violations (12 views) |
| `npm run e2e:walkthroughs` | **FAIL**: `paste preview: label-content-name-mismatch` | **PASS**: 12 steps, 0 violations (4 views) |
| `npm run e2e:human` | **FAIL**: `settings (personal): label-content-name-mismatch` | **PASS**: 15 steps, 0 violations (6 views) |
| `electron-builder --dir` + `xvfb-run node e2e/desktop.e2e.mjs` | – | **PASS**: 13 steps, 0 renderer errors (CSP, isolation, offline, persistence, backup/restore/undo, live file workspace) |

The three CI failures of run 49528553979 were reproduced on the parent with the same test scripts, and they disappear on the candidate. The fix is the actual cause, not an environment difference.

The fix is accessibility-correct:
- the visible text "KPA" plus "Formulation and Calculation" is now contained in the accessible name "KPA Formulation and Calculation";
- below `sm` only "KPA" is visible, which is still a prefix of the name.

## 3. Upgrade and migration (R4)

**Actual Linux upgrade on the real default profile.** Script: `evidence/r1-upgrade-linux.mjs`. Test environment:
- `HOME` / `XDG_CONFIG_HOME` pointed at a fresh temporary directory;
- **no** `POLYLAB_TEST_USER_DATA` override.

**Steps:**
1. The 0872121 package (PolyLab AI 2.2.0-rc.1) opens the default profile and creates a formulation from a template.
2. It sets a local display name, then creates a live file workspace with another name.
3. The 518a263 package (KPA Formulation and Calculation 2.2.0-rc.2) opens the same profile.

**Checks, all passing:**
- `userData` and `sessionData` = `~/.config/PolyLab AI` in both versions; no new profile directory is created.
- File mode is restored with the file display name.
- The local key is **byte-identical** to the old version at close.
- "Return to local storage" brings back the pre-upgrade local database and its formulation.
- 0 renderer errors.

**Control.** The same script with old → old also passes.

**Workspace file content.** In both runs the file is rewritten on reopen with a different JSON key order. Content is semantically identical:
- 42/42 library records;
- 1/1 formulation;
- equal after sorted-key comparison.

This is pre-existing renderer behaviour, not caused by the rename (informational).

**Windows (CI, job 153442375312).** Inspected log excerpt: `evidence/logs/ci-windows-153442375312-excerpt.log`.
- The audited `PolyLab-AI-Setup-2.2.0-rc.1.exe` is installed and seeded.
- `KPA-Formulation-and-Calculation-Setup-2.2.0-rc.2.exe` is installed over it.
- The marker is found and still calculates; the data folder is `%APPDATA%\PolyLab AI`.
- The full desktop e2e passes on the upgraded install.
- Uninstall keeps the data; reinstall works; the portable exe runs with the correct title.
- The upgraded program stays in `%LOCALAPPDATA%\Programs\PolyLab AI\` with the new exe name. This is cosmetic.

## 4. Package (independently re-hashed)

The artifact 17003463854 ZIP SHA-256 is `64b2605e4a16020ec8d5b9d1e209a37a8f0cc03490a263adbb17d18488ca74d2`, equal to GitHub's digest.

| File | SHA-256 (equals `SHA256SUMS.txt` and the CI log) |
|---|---|
| `KPA-Formulation-and-Calculation-Setup-2.2.0-rc.2.exe` | `a9869c8fc9de1e3eb496ef6a9f694b9b1dd6d9240e45c7188246e27eb17ca4ff` |
| `KPA-Formulation-and-Calculation-2.2.0-rc.2-portable.exe` | `3e4ec40019f41fc72ac6a330d644ed41ff926d9e8546d115c4fe55889b7cc225` |

**Installed `app.asar`** (SHA-256 `18a7ce62…976e`):
- 14 entries, **no `node_modules`**;
- the file list is identical to the Linux build of the same commit;
- the JS/CSS bundles and `electron/*.cjs` are byte-identical to the Linux build and to the source;
- `index.html` differs only in whitespace (CRLF);
- the embedded `package.json` has no `dependencies`.

The installers are unsigned, as with rc.1.

## 5. Scientific and data-integrity invariance

All original audit scripts from `c098893` and the requalification probes from `5ee7d72` were re-run on 518a263 and compared with the 0872121 outputs:
- the 14 original scripts;
- rq-s1, rq-s2-*, rq-d2;
- the adapted wp5 workspace probe.

Results:
- **No numeric or status difference.** The only diff is a random reaction id in one wp3 item key.
- The 3,000-case random solver status/mass file is **byte-identical** (`s2-status-518a263.json` equals the 0872121 file).
- R2-1 is unchanged: `contradictory` on the zero-forced line case, as at 0872121. It is not fixed and not worsened.
- The original `wp5-workspace.audit.test.ts` shows the same 5 harness-artefact failures as at 0872121 (see the 5ee7d72 report §3).

## 6. Findings

No blocking or new defects in scope.

**Informational:**
1. **Visual-preview workflow not run on CI at the exact head.** The workflow is not on `main`, so `workflow_dispatch` is unavailable. The browser suites were run by this reviewer locally with Chromium 158, which may differ from the CI Chromium. Low residual risk; it is the same suites that failed in CI.
2. **Upgrade residue not checked.** Neither CI nor this review checked whether the old `PolyLab AI.exe`, the old uninstaller entry, or the old Start-menu/desktop shortcuts remain after the over-install. This is **NOT TESTED**; a one-time manual check on Windows is recommended.
3. The install directory keeps the legacy name `Programs\PolyLab AI`, which is cosmetic. `app-update.yml` is packaged but no updater code exists.
4. As in the earlier review, the sandbox proxy refused 6 connection attempts to `redirector.gvt1.com` during the Playwright-driven desktop e2e. The origin was not attributed.
5. Carried over unchanged from 0872121:
   - R2-1 (Low);
   - duplicate-id recovery gap;
   - A-2/A-3;
   - unsigned installer;
   - the restricted-pilot limitations.

## 7. Recommendation

- PR #9 is technically fit to be merged **into `chatgpt/visual-2.2-kpa-branding`** at the owner's discretion.
- The branding successor (518a263) preserves the audited pilot's engine, storage, schema, dependencies and user data across an upgrade.
- It may replace 0872121 as the restricted-pilot build only by explicit owner decision, after the manual check in §6.2.
- The same pilot restrictions apply (#3 report §7).
- General release remains blocked on R2-1 and the duplicate-id recovery path.

## 8. Not tested

- Windows install/upgrade on a reviewer-controlled host (CI evidence only).
- Upgrade residue (shortcuts, old exe and uninstaller).
- macOS.
- Screen readers.
- Human usability.
- CI-identical Chromium for the browser suites.

## Evidence

All under `evidence/`; SHA-256 values in `evidence/SHA256SUMS.txt`.

| Path | Contents |
|---|---|
| `identity.txt` | candidate identity and delta |
| `logs/r1-cand3-*.log` | candidate runs |
| `logs/r1-parent-b06becb-*.log` | parent control runs |
| `logs/audit-cand3-*.log` | audit-script outputs |
| `logs/ci-windows-153442375312-excerpt.log` | CI upgrade, uninstall and portable steps |
| `ci-artifact-hashes.txt` | re-hash of the CI artifact, installers and `app.asar` |
| `s2-status-518a263.json` | per-case random solver results |
| `r1-upgrade-linux.mjs` | upgrade probe |
| `desktop-window.png` | screenshot of the desktop window |
