# Changelog

All notable changes to this project. Format: [Keep a Changelog](https://keepachangelog.com/), versions follow
semantic versioning.

## [1.2.0-rc.2] — 2026-12-13 — Release candidate 2 (polish, UX and bug hunting)

### Fixed — calculation and data integrity
- **P0 — a fixed amount was rescaled when the batch size was typed.** With the epoxy–amine example and DBU
  fixed at 0.1225 g, typing 25 g as the total scaled DBU to 0.2475 g. Changing the batch size now keeps every
  amount marked *fixed* (lock icon) and solves the rest for the new total; if the fixed amounts alone exceed the
  new total, the change is refused with an explanation. Proportional scaling is used only when nothing is fixed.
- **P1 — paste with a header row put values on the wrong materials.** Pasting `Mass  wt%` / `12  70` / `3  25`
  into the first mass cell treated the header as row 1, so 12 g went to the second material. Header rows are now
  recognised and dropped; recognised header names (mass, wt%, mmol, volume) choose the columns.
- P1 — a focused cell kept showing a stale number after the formulation became unsolvable; it now shows the
  current state (empty or "—").
- P1 — *Fix* on a calculated row silently replaced its target (e.g. "1 phr"); a notice now says what was
  replaced, and Ctrl+Z restores it.
- P1 — changing the reaction mechanism silently reinterpreted a ratio target (e.g. NH₂ : AcAc became N–H :
  epoxide); a notice now says so, and a ratio that has no meaning for the new mechanism is removed with a notice.
- P1 — a multi-row paste could replace targets or make the formulation unsolvable without warning. Pastes that
  do this, or that contain mathematically dependent columns (e.g. mass *and* wt% for the same material), open a
  preview (now / after paste / resulting status) first; Cancel changes nothing; Apply is one undo step.
- P1 — a value typed but not confirmed with Enter/Tab was lost when the window or tab was closed or reloaded.
  It is now committed and saved on close; the desktop app also flushes storage to disk before quitting.
- P2 — the page scrolled sideways in narrow windows (e.g. 150 % scaling on a 1366 × 768 or 1024 × 768 screen):
  visually hidden table labels escaped their scroll containers.
- P2 — Sample ID label wrapped; names were centred in Saved projects; long dates.

### Added
- **Weighing mode** (Weigh button): target, actual, deviation (g and %), tolerance, progress "n of N weighed",
  actual functional-group ratio when complete. Saved as the formulation's lab record (no separate notebook).
- **Rectangular selection**: Shift+click or Shift+arrows select cells; Ctrl+C copies the block as Excel text.
  Row numbers select whole rows.
- **Projects**: a Project field (with suggestions); Saved projects can be grouped by project, reaction system or
  series, and search covers project and reaction.
- **Comparison**: rows that differ are highlighted; amounts as g, wt% or mmol; "only rows that differ"; sample
  ID, project and reaction rows.
- Header actions: Weigh, Duplicate, Create series, Save version (Ctrl+S), Export; Ctrl+P prints the recipe.
- **Data safety**: "Saved / Not saved" indicator; backup reminder (after a week of un-backed-up changes, or 10
  changed formulations; snooze one week); storage-use display and warning above 70 %; restore and reset keep the
  previous data and offer *Undo restore/reset*.
- Tests: 24 new unit tests (rescaling, paste planning incl. header rows, backup reminder, safe restore, storage
  full); browser walkthrough of ten practical scenarios (`npm run e2e:walkthroughs`); desktop smoke test checks
  window fit, dialog placement and overflow, also at 125 % and 150 % scaling; Windows CI installs the previous
  release candidate, adds data, upgrades, uninstalls (data kept), reinstalls and starts the portable exe.

### Changed
- Scientific wording: the ideal gel point is a reference, not a bound. Measured gel points may deviate in
  either direction because of cyclization, unequal reactivity, reaction selectivity, phase separation and other
  non-ideal effects (previously: "real gel points are later than predicted"). Similar one-directional statements
  about sol fraction and crosslink density were corrected.
- Result markers: "ideal theory" (was "model"), with a one-line legend: exact / ideal theory / empirical / needs
  experiment / measured (lab records).
- "Lock" on calculated rows is now "Fix"; on entered rows the lock means "kept fixed when the batch size changes".
- Default Saved-projects grouping is by project.
- Desktop: spell-check disabled at session level (it could download dictionaries).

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
