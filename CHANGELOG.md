# Changelog

All notable changes to this project. Format: [Keep a Changelog](https://keepachangelog.com/), versions follow
semantic versioning.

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
