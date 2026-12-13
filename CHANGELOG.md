# Changelog

All notable changes to this project. Format: [Keep a Changelog](https://keepachangelog.com/), versions follow
semantic versioning.

## [1.2.0-rc.1] — 2026-12-13 — Release candidate

### Added
- **Windows desktop app** (Electron): installer (per-user NSIS, shortcuts, choice of folder) and portable
  `.exe`; starts without a terminal; fully offline (internet requests blocked, page sandboxed without Node.js);
  data in `%APPDATA%\PolyLab AI`, kept on uninstall; Save-as dialog for exports and backups; *File → Open data
  folder*; *Help → About* with version; window title with version; single instance; app icon.
- GitHub Actions workflow `windows-build.yml`: builds both executables on Windows, runs the tests and a desktop
  smoke test against the packaged `.exe`, uploads the files with SHA-256 checksums.
- Spreadsheet: paste a block of cells from Excel into the mass / wt % / mmol / volume columns; select rows with
  Shift+↑↓ or Shift+click and copy them as tab-separated text.
- *Replace with another material…* in the row menu (keeps the row's amount or target).
- Material search shows molar mass / Mn and functional groups for each match.
- Chemistry warnings (e.g. thiol–ene with acrylates, multifunctional ROP monomer) are shown in the always-visible
  line under the results ("Check:").
- Settings → About (version, desktop/browser); wording "on this computer" in the desktop app.
- Reference cases for nine reaction families (epoxy–anhydride, polyester, polyamide, thiol–ene, thiol–yne, NIPU,
  hydrosilylation, ROP, ROMP) and twelve practical workflows; import/export, backup, persistence and migration
  round-trip tests (134 tests in total); accessibility audit (axe-core) and new interactions in the browser e2e;
  desktop e2e. Documents: USER_GUIDE.md, KNOWN_LIMITATIONS.md, screenshots in `docs/screenshots/`.

### Changed
- Model status *validated* for epoxy–anhydride (stoichiometry only), polyesterification, polyamidation,
  thiol–ene, thiol–yne, NIPU, hydrosilylation, ROP and ROMP.
- Dialogs keep keyboard focus inside, close with Escape and return focus; menus support arrow keys.
- Secondary text contrast raised to WCAG AA; tables have labelled action columns.

### Fixed
- Epoxy–anhydride reported "no gelation" from A–B statistics that cannot describe its alternating mechanism; gel
  point and network predictions are now withheld with an explanation.
- Chemical-library CSV export lost measured equivalent weights and AHEW (groups now `id:count@EW`, new `ahew`
  column; older files still import).
- The material search box lacked `aria-controls`/`aria-activedescendant` while open.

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
