# Progress

## Current state (2026-12-14) — 1.3.0-rc.1 (product design system and UX architecture v2)

Redesigned interface on the unchanged engine: Workspace / Materials / Settings; Workspace landing with recent
work, projects and one group per series; formulation workspace with Recipe / Analysis / Weigh / Series tabs;
Compare page; inline messages; design tokens. Fixed: series grouping by stable id and member names, weighing
completion vs acceptance with review, records evaluated against their recipe snapshot. Spec, baseline and
results: [docs/UX_SPEC_v2.md](docs/UX_SPEC_v2.md); runs: [VALIDATION_REPORT.md §0](VALIDATION_REPORT.md).

| Check (1.3.0-rc.1) | Result |
| --- | --- |
| `npx tsc --noEmit -p .` | pass |
| `npx vitest run` | 165 / 165 tests pass (10 files) |
| `npm run build` | pass |
| `npm run e2e` | 33 / 33 steps, 0 errors, 0 axe violations in 12 views |
| `npm run e2e:walkthroughs` | 12 / 12 steps (10 scenarios, interaction counts, narrow windows), 0 errors |
| Desktop e2e (Linux build, Xvfb) | 10 / 10 steps at 100 / 125 / 150 % |
| Desktop data seed/check (Linux build) | pass |
| Windows CI run 49223416501 (commit ece08ed) | success: 165 tests; packaged app 10 / 10 at 100 / 125 / 150 %; 1.2.0-rc.2 → 1.3.0-rc.1 upgrade keeps data; uninstall keeps data; reinstall; portable starts |

## Previous state (2026-12-13) — 1.2.0-rc.2 (release candidate 2: polish, UX, bug hunting)

rc.2 fixes one P0 (a fixed catalyst was rescaled when the batch size was typed) and the P1 defects found in a
product audit and ten scripted walkthroughs (header-row paste shift, stale value in a focused cell, silent target
replacement, silent ratio reinterpretation on a mechanism change, unpreviewed conflicting pastes, unconfirmed
edit lost on close). Added: weighing mode, rectangular selection, projects and grouping, a comparison that
shows differences, backup reminder, storage warning, undoable restore/reset, saved-state indicator; corrected
gel-point wording. Findings: [UX_DESIGN.md §9](UX_DESIGN.md). Checks: [VALIDATION_REPORT.md](VALIDATION_REPORT.md)
§1, §5, §6, §6b.

| Check (rc.2) | Result |
| --- | --- |
| `npx tsc --noEmit -p .` | pass |
| `npx vitest run` | 158 / 158 tests pass (9 files) |
| `npm run build` | pass |
| `npm run e2e` | 29 / 29 steps, 0 errors, 0 axe violations in 9 views |
| `npm run e2e:walkthroughs` | 10 / 10 scenarios, 0 errors, 0 axe violations in 4 new views |
| Desktop e2e (Linux build, Xvfb) | 10 / 10 steps at 1366×768 and 1920×1080, 100 / 125 / 150 % |
| Desktop data seed/check (Linux build, real data folder) | pass |
| Windows CI run 49162111225 (commit 28b2381) | success: 158 tests; packaged app 10 / 10 at 100 / 125 / 150 %; rc.1 → rc.2 upgrade keeps data; uninstall keeps data; reinstall; portable starts |

## Previous state — 1.2.0-rc.1 (release candidate)

Branch `claude/great-gauss-s1vxxe`. Local-first React/TypeScript application with a pure TypeScript calculation
engine, delivered as a browser build and a Windows desktop app (Electron). Earlier stages: v1.0.0 (engine and
first UI), v1.1.0 (UX redesign, see [UX_DESIGN.md](UX_DESIGN.md)).

### Checks actually run for the release candidate

| Check | Result |
| --- | --- |
| `npx tsc --noEmit -p .` | pass |
| `npx vitest run` | 134 / 134 tests pass (7 files) |
| `npm run build` | pass (chunk-size warning only) |
| `npm run e2e` (Chromium, production build) | 29 / 29 steps, 0 browser errors, 0 axe-core violations in 9 views |
| Desktop e2e on the packaged Linux build (Xvfb) | 8 / 8 steps |
| Windows portable `.exe` cross-built on Linux | built and inspected (x64 GUI, icon, version); not run |
| Windows CI (`windows-build.yml`, windows-latest, commit 2220e53) | pass: 134 tests, installer + portable built, 8 / 8 desktop e2e steps on the packaged `.exe` |
| Visual review of screenshots (1366×768, 1440×900, 1920×1080, desktop window) | no overflow; one noisy warning found and removed |

Details: [VALIDATION_REPORT.md](VALIDATION_REPORT.md). Limitations and unverified items:
[KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md). User guide: [USER_GUIDE.md](USER_GUIDE.md).

## Milestone 0 — repository audit (findings)

Starting point: commit `196c346` (local tag `baseline-prototype-196c346`, history preserved).

- The prototype was a Google AI Studio app: CDN Tailwind + import map, a 1541-line `App.tsx`, a stale
  duplicate `src/` tree, no tests, and a Gemini-based "property lookup" that could invent chemical properties
  (incompatible with the "unknown stays unknown" and "no paid API" requirements).
- Scientific defects found in the prototype:
  - Carothers X̄n computed from Σeq/Σn, wrong off-stoichiometry;
  - Flory–Stockmayer gel point ambiguous about whose conversion it reports and wrong for r > 1;
  - homopolymerisation handled by doubling f (×2 hack);
  - several wt % additives computed relative to the binder only, regardless of the stated basis;
  - moles ignored purity while EW-based equivalents included it (inconsistent double/no correction).
- Reused (ported and re-verified): reaction-family catalogue, sites-per-group rules, industrial EW conversions,
  and the prototype's stored materials (migrated automatically from the old `materials` localStorage key).
- `Smart-Polymerisation-Calculator-` (sibling repository) is an older copy; it was not modified.
  VitriFit/KPA were not touched.

## Milestones delivered

| Milestone | Content | State |
| --- | --- | --- |
| 1 Scientific foundation | units, chemical schema, groups, reaction models, coefficients, formula parser, library | done |
| 2 Constraint solver | linear system with redundancy/contradiction attribution, bases, stocks, purity, solids, retained mass | done |
| 3 Reaction & network engine | step/self/trimerization/chain/living models, FS, MM, Carothers, Mayo–Lewis/Skeist, living Mn, ledger, multi-reaction | done |
| 4 UI | Home, workspace (left set-up panel, editable table, live results, bottom tabs), library, screening, saved, methods, settings | done |
| 5 Records, series, export | lab records, versions, series, CSV/XLSX/JSON/recipe | done |
| 6 Validation & docs | 65 tests, e2e, six documents | done |
| 7 UX redesign (v1.1) | four destinations, quick/design entry, spreadsheet table, friendly status | done |
| 8 Release candidate (1.2.0-rc.1) | reaction-family and workflow cases, round trips, accessibility, block paste, Windows app | done |
| 9 UX architecture v2 (1.3.0-rc.1) | three destinations, formulation tabs, series identity, record snapshots, compare | done |
| 10 Human-centered design v3 (1.4.0-rc.1) | simulated-persona audit, visual identity, cell grammar, plain-language targets, guidance, Analysis interpretation, personal landing, Weigh/Series/Compare refinements | done (Windows CI: see VALIDATION_REPORT §00) |

## Known issues / limitations

See [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) (single, current list) and SCIENTIFIC_METHODS §14.
