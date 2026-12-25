# BRANDING-QUAL-01 — accessibility correction evidence (2026-12-16)

## Identity and scope

- Issue #7, amendment https://github.com/khoabui0311-dev/Smart-Polymerisation-Calculator/issues/7#issuecomment-7750805538; coordination #6.
- Parent `b06becbc1df779d26c148028a92e21c28589c487`; tree `9f8d1963f9ba901f52dadd7e79f4c925e88383e8`; lockfile blob `eeed299447ae1c91bf346e8e20ddab53d6dfe780`.
- Frozen restricted pilot `0872121580955820bb6e51342cd3b1f68be5fabc` is not changed or promoted. The task branch is `work/branding-qual-01` against `chatgpt/visual-2.2-kpa-branding`.
- Sole product edit: `src/ui/App.tsx`, baseline blob `7a37d7c4fcf742cc87a6bb64468476ef55b97df6`, correction blob `dda57fb22780fca13758bd0915ff0f7f1feb9054`. Never change the scientific engine, database, appId, storage, lockfile, CI, installer or tests.

## D1a — reproduced defect

CI baseline job https://github.com/khoabui0311-dev/Smart-Polymerisation-Calculator/actions/runs/49528553979/job/152486568928 reported serious `label-content-name-mismatch` in three views. Retrieved original job logs and reproduced each on the baseline production build using copies of the three original E2E scripts with only diagnostic print statements added immediately before the untouched zero-violation assertion. The diagnostic copies are not part of this candidate. All three failed at the original axe assertion, reproducing the exact CI view and selector:

| Original script / assertion line | View | Actual reported selector | Violations |
| --- | --- | --- | --- |
| `workflow.e2e.mjs:439` | replace-material dialog | `.text-\\[15px\\]` | 1 serious |
| `walkthroughs.e2e.mjs:139` | paste preview | `.text-\\[15px\\]` | 1 serious |
| `human.e2e.mjs:124` | settings (personal) | `.gap-1\\.5` | 1 serious |

All three `axe` nodes were the same actual header button (not the dialog content or settings controls):

```html
<button class="flex shrink-0 items-center gap-1.5 text-[15px] font-semibold tracking-tight text-slate-900" aria-label="KPA Formulation and Calculation" title="KPA Formulation and Calculation">
<!-- decorative SVG omitted -->
<span class="flex flex-col items-start leading-tight"><span>KPA</span><span class="hidden text-[10px] font-medium sm:block">Formulation and Calculation</span></span>
</button>
```

Recorded actual DOM in all three failures: `innerText = "KPA\nFormulation and Calculation"`, `textContent = "KPAFormulation and Calculation"`, `aria-label = "KPA Formulation and Calculation"`, Playwright ARIA snapshot `- button "KPA Formulation and Calculation"`. Axe reported "Text inside the element is not included in the accessible name". JSX adjacency removes the separating whitespace in DOM text even though the flex layout puts the spans on separate lines.

Before editing source, a live DOM-only diagnostic in Settings inserted a single space text node between the spans. With the original axe rule set, desktop 1366px went from one violation to zero; ARIA snapshot, visible text and button dimensions stayed identical (147.484375 x 31.25 CSS px). At 390px only `KPA` is visible; zero violations before and after; button dimensions unchanged (55.34375 x 20 px). No hidden label or rule-suppression technique used.

## D1b — correction

Explicitly add `{' '}` between the existing two spans with an explanatory JSX comment. Rendered textContent now has the same naturally spaced name as the existing `aria-label`; whitespace-only item does not affect the flex layout. No change to classes, accessible name, tooltip, click action or responsive visibility. Build CSS artifact basename matched the baseline (`index-BTvX5M4n.css`).

## Reproduction environment and tests

Linux x86_64, Node 24.24.0, npm 11.21.3; axe-core 4.14.1 from lockfile. Direct HTTPS clone using the supplied CA required credentials unavailable in this executor; GitHub connector materialized all 116 test/build-relevant files at the exact parent (including all src, tests, e2e, electron, build and public files, package/lock/config and relevant documentation). Git blob SHA-1 verified on every file. Historical screenshots and unrelated docs were not materialized, so this is a byte-verified runnable subset, not a native full Git checkout. After editing, verification reported 116 checked, zero missing, one changed: `src/ui/App.tsx` only. Remote Git tree construction preserves every unmaterialized parent entry.

Ran `npm ci` successfully, then built the parent. Browser download via `npx playwright install chromium` failed HTTP 403 (CDN access). For an actual alternate Linux browser, installed Playwright 1.66.0 and `@sparticuz/chromium@158.0.1` in a separate runner directory, extracted its executable using `chromium.executablePath()` and observed actual Chromium 158.0.8127.0. Set `PLAYWRIGHT_BROWSERS_PATH` to an isolated cache with the Chromium executable linked at `chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell` and made external Playwright resolvable via a local untracked node_modules symlink. Re-ran `npm ci` from the exact lock before candidate tests; no project dependency or lockfile change. This is not the standard Playwright Chromium 160 CI browser or Node 22 runner. Use the existing workflow to qualify its exact-head environment; no alteration to workflow, test sources, axe config, skip list or assertions.

Candidate commands (unaltered package scripts; all exit 0):

| Command | Actual result |
| --- | --- |
| `npm run typecheck` | exit 0 |
| `npm test` | 31 test files passed; 312 tests passed |
| `npm run build` | exit 0; Vite 6.4.6 build; existing bundle-size / PURE annotation warnings |
| `npm run e2e` | 33 steps, 0 browser errors, 0 accessibility violations in 12 audited views |
| `npm run e2e:walkthroughs` | 12 steps (10 scenarios, interaction counts, narrow-window check), 0 browser errors, 0 accessibility violations in 4 views (paste preview, weighing, compare page, settings with undo restore) |
| `npm run e2e:human` | 15 steps, 0 browser errors, 0 accessibility violations in 6 views (settings personal, analysis interpretation, theory calculation context, weigh with next marker, landing with project sidebar, material library group filters) |

All 60 browser steps and 22 audited view invocations passed; all three formerly failing views are explicitly in those original scripts. Automated walkthroughs are not human usability evidence. The unit test report includes preserved existing scientific/persistence regression coverage; it is not an independent scientific audit. Exact E2E test blobs unchanged: workflow `fd1b38f46ee47e8d70f043aee270f04ee195fa2a`; walkthroughs `9530b00d261cdb3c5cc5ebcb051975c75a9cb9d5`; human `e3e599d833e2743ca671da85fc02964512640bb1`.

## Remaining gate / handoff

The executor is Linux; no Windows installer upgrade or Windows scaling/portable/uninstall/reinstall test was run locally. Local desktop GUI is unavailable (DISPLAY unset and Xvfb absent). Existing `.github/workflows/visual-preview.yml` has push filters only for `chatgpt/visual-*` and `chatgpt/builder-v2`, plus `workflow_dispatch`; the assigned `work/branding-qual-01` branch is not auto-triggered by push. Run the existing workflow on this exact committed task branch via manual dispatch if available; Windows is gated on preview success and must install the exact prior audited rc.1 artifact from run 49520991069, seed the marker, upgrade to the exact candidate, check same historical userData/sessionData and marker, uninstall/reinstall, and exercise portable/scaling. Do not waive this gate or substitute same-version reinstall. No release, merge, acceptance or adoption by developer. Independent reviewer owns verdict.
