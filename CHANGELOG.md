# Changelog

All notable changes to this project. Format: [Keep a Changelog](https://keepachangelog.com/), versions follow
semantic versioning.

## [1.1.0] — 2026-12-13 — UX redesign

Product redesign of the interface; the calculation engine, saved data format and exports are unchanged.
Rationale and audit: [UX_DESIGN.md](UX_DESIGN.md).

### Changed
- Navigation reduced to four destinations: Formulations, Chemical Library, Saved Projects, Settings
  (scientific methods reachable from Settings and from each formulation).
- Home is now "Formulations" with two entry workflows — Quick calculation and Design formulation — plus recent
  formulations and examples.
- Formulation workspace rebuilt as a vertical document: reaction, human-readable targets, editable materials
  table, plain-language status, key results, assumptions summary; scientific analysis, calculation details, lab
  records and version history are collapsible sections. The permanent results sidebar and per-line category
  badges were removed from routine views (categories remain as quiet labels).
- Screening moved into the workspace as "Create series" (choose variable → values → fixed targets →
  comparison table; chart optional). Old `#/screening` links redirect.
- Saved Projects groups series members; status shown as Ready / Incomplete / Needs attention.
- Material form: essentials first, advanced properties under "More properties"; only the name is required.
- Visual system: white background, fewer borders, consistent inputs and buttons, visible focus rings.

### Added
- Spreadsheet table: direct cell entry (mass, wt %, mmol, volume), keyboard navigation, column paste,
  multi-row paste of "name ⇥ amount ⇥ unit", lock/unlock, row reorder, column chooser, mass unit selector,
  copy table, editable total (batch target or proportional scaling), undo/redo.
- Friendly status messages with one-click actions; summarised purity and other assumptions.
- Reaction suggestions from the functional groups present (never auto-selected).
- Library favourites, recently used, CSV import/export.
- Tests: `tests/ux.test.ts` (12 tests for messages, paste parsing, CSV); new 25-step browser walkthrough with
  screenshots at 1366×768, 1440×900 and 1920×1080.

### Fixed
- Number formatting of targets ("30 %" instead of "30.0000 %").
- Utility width classes on inputs were overridden by component styles (component classes now in a CSS layer).

## [1.0.0] — 2026-12-13

Complete rewrite as **PolyLab AI — Polymer Formulation & Reaction Design Studio**. The previous prototype is
preserved in git history (commit `196c346`).

### Added
- Pure TypeScript calculation engine (`src/engine`): units, functional groups, 31 reaction models with status
  registry, per-gram coefficients with purity/solids/stock handling, linear constraint solver with diagnosis,
  evaluation, network theory (Carothers, molecule counting, Flory–Stockmayer, Macosko–Miller pre/post-gel,
  rubber elasticity), Mayo–Lewis/Skeist, living polymerization, functional-group ledger, formula parser.
- Built-in chemical library (42 records, formula-derived molar masses, no invented properties).
- Local database with schema version, autosave, version snapshots, corrupt-data protection, backup/restore,
  migration of materials from the prototype.
- UI: home with templates, formulation workspace, chemical library editor, screening series, saved
  formulations with comparison and JSON import, scientific methods page, settings.
- Laboratory records (actual amounts) with deviations and recalculated stoichiometry.
- Exports: XLSX, CSV, JSON, printable lab recipe.
- Tests: 65 vitest reference/model/workflow tests; Playwright end-to-end workflow test.
- Documentation: README, ROADMAP, PROGRESS, SCIENTIFIC_METHODS, VALIDATION_REPORT, CHANGELOG.

### Removed
- Gemini API property lookup (could invent properties; paid external service).
- CDN Tailwind/import map, the monolithic `App.tsx` and the stale duplicate `src/` tree.

### Fixed (relative to the prototype)
- Carothers X̄n off-stoichiometry, Flory–Stockmayer conversion ambiguity and r > 1 handling, homopolymerization
  functionality, additive basis, inconsistent purity correction of moles vs equivalents.
