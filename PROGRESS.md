# Progress

## Current state (2026-12-13) — v1.1.0 (UX redesign)

All milestones 0–6 of the mission are implemented on branch `claude/great-gauss-s1vxxe`. The application is a
local-first React/TypeScript single-page app with a pure TypeScript calculation engine.

### Checks actually run in this session

| Check | Result |
| --- | --- |
| `npx tsc --noEmit -p .` | pass |
| `npx vitest run` | 77 / 77 tests pass |
| `npm run build` | pass (chunk-size warning only) |
| `npm run e2e` (Chromium, production build) | 25 / 25 steps pass, 0 browser errors |
| Visual review of screenshots (1366×768, 1440×900, 1920×1080) | no horizontal overflow; issues found and fixed are listed in VALIDATION_REPORT §4 |

Details: [VALIDATION_REPORT.md](VALIDATION_REPORT.md). UX audit, information architecture and interaction
rules of the v1.1 redesign: [UX_DESIGN.md](UX_DESIGN.md). Not done: tests with real users, screen-reader audit,
browsers other than Chromium.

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

## Known issues / limitations

- JS bundle ≈ 1 MB (recharts + app); acceptable for a local tool; code splitting not yet done.
- Many form labels are visual only (not programmatically associated); key controls carry `aria-label`s.
  A full accessibility pass is pending.
- Model families marked *implemented* lack family-specific reference cases (see SCIENTIFIC_METHODS §13).
- See SCIENTIFIC_METHODS §14 for scientific limitations (no cyclization, unequal reactivity, AB-type
  molecules in FS/MM, additive volumes, no Tg/kinetics models).
- Copy/paste: the table can be copied as TSV and actual masses can be pasted as a column; pasting a whole
  formulation table from Excel into the workspace is not implemented.
- Only Chromium was tested end-to-end.

## Next task

Add family-specific reference cases (epoxy–anhydride with accelerator stoichiometry, polyesterification with
water removal, thiol–yne, NIPU) to promote those models to *validated*; then accessibility labels and bundle
splitting. See [ROADMAP.md](ROADMAP.md).
