# Changelog

All notable changes to this project. Format: [Keep a Changelog](https://keepachangelog.com/), versions follow
semantic versioning.

## [2.3.0-rc.1] — 2026-12-25 — New screens and material database

Details: [docs/CANDIDATE_2.3.0-rc.1.md](docs/CANDIDATE_2.3.0-rc.1.md). No change to the equations.

### Added
- 151 more materials (193 in total), and the source of each value beside it.
- Lots with the values of their certificate, and bottles with dates and place.
- Import of a material list from Excel, with a template to fill in and a preview.
- Weighing one material at a time, with the bottles of the lab to choose from.
- The arithmetic beside every result in Analysis.
- A share in % says what it is a share of, with the mass that each choice gives.

### Changed
- *Workspace* is now *Recipes*: one list with filters for project and status, in place of the project sidebar and shortcuts.
- One Recipe page in place of the Builder and Spreadsheet views, with key results and group balance.

### Fixed
- Rounding noise in residual groups is shown as 0.
- The Weigh tab no longer fails when a recipe becomes unsolved while it is open.
- Missing labels for screen readers, and text with too little contrast in the recipe table.

## [2.2.0-rc.4] — 2026-12-25 — Complete lab records

Details: [docs/CANDIDATE_2.2.0-rc.4.md](docs/CANDIDATE_2.2.0-rc.4.md). No change to the calculation. Versions between 1.4 and this one are
described in the pull requests and in `docs/`.

### Added
- **Lot used** for each weighed material, separate from the planned lot, on screen and in the printed record.

### Fixed
- The printed record now lists amounts of materials that were later removed from the recipe.
- A finalized record from before recipes were kept with records says that its targets follow the current recipe.
- Amounts too large to add up are refused; a total no longer reads *Infinity*.
- A new record gets the date of the place where the computer is, not the UTC date.
- A long lot number is shown in full in the recipe table.

## [1.4.0-rc.1] — 2026-12-14 — Release candidate 1 (human-centered product design v3)

No change to the scientific engine (reaction models, solver, network theory, evaluation). All capabilities,
data and records of 1.3 remain; the stored data format is unchanged (two optional settings were added).
Design audit, findings and specifications: [docs/HUMAN_CENTERED_DESIGN.md](docs/HUMAN_CENTERED_DESIGN.md);
before/after screenshots: `docs/screenshots/v3/baseline/` (= 1.3) and `docs/screenshots/v3/after/`.

### Changed — visual identity
- Forest-teal primary (#174E46) with sage (#84B5A7) for quiet data accents and progress, a light canvas
  (#F6F7F9) behind white work surfaces, and a warm accent (#D9AD70) reserved for *fixed* quantities.
  Fewer borders; hierarchy by type, spacing and grouping. Secondary text is slightly darker so it keeps AA
  contrast on the canvas (axe-core: 0 violations).
- Motion only for meaningful state changes (a brief sage highlight on calculated cells that changed); all
  animation and transitions are switched off under the system setting *reduce motion*.

### Changed — formulation workspace
- **Cell grammar.** *You entered* (white input with a teal rule), *fixed* (warm rule and tint, lock icon),
  *calculated* (plain figures), *needs a value* (dashed amber outline, placeholder "needs a value"),
  *conflict* (red outline). The legend below the table uses the same swatches.
- **Plain-language targets.** The batch target reads "Prepare [10] [g] [in total / of reactive components /
  of dry solids / of resin / of final dry material]"; the expert term (batch size, reactive mass, retained dry
  mass) stays in the tooltip. IPN network shares read "Thiol–acrylate network share of the final dry material
  [80] wt%" and are editable in place. Ratio targets keep the expert name (e.g. "N–H : Epoxide ratio").
- **Optional ratio slider** beside each functional-group ratio (0.5–1.5 around values in that range).
  The numeric field stays the precise entry; the slider applies the value once, on release, as one undo step,
  and never changes the target type.
- **Status guidance.** Every incomplete or error state says what is missing, *why* it matters and offers the
  next action. The solved state lists the satisfied targets (or their count), offers the next steps (Start
  weighing, Analysis, Series) and states that a solved recipe is consistent arithmetic, *not* a prediction of
  experimental success or safety. The title "Ready to weigh." is unchanged.
- The recipe, analysis, weigh and series views sit on one white work surface; the formulation header sits on
  the canvas.

### Changed — Analysis
- New **Interpretation** section first: functional-group balance as two labelled bars (meq), ratio, limiting
  group and excess %, ideal gel conversion on a 0–1 scale marked *ideal theory*, composition bars with their
  basis (wt% of the total as weighed) and the theoretical mass balance from what is weighed to the retained dry
  mass (solvent and removed byproduct subtracted). The ledger, composition tables, predictions and traceability
  follow unchanged; the former "Functional-group balance" table is now titled "Functional-group ledger".

### Changed — IPN / complex formulations
- Network summary columns state their basis: "Mass weighed (g)" and "Share of total weighed" (with a compact
  bar); the note says the dry composition is in Analysis and that composition does not establish morphology.

### Changed — Workspace landing
- Greeting (with the optional name from Settings), the three entry points, **Continue where you left off**
  (four cards with the next step, e.g. "Weighing in progress", "Ready to weigh"), **Your materials**
  (favourites and most used; one click starts a quick calculation with that material), **Start from a template**,
  and a **collapsible project sidebar** (All formulations, each project, No project, Archived; the collapsed
  state is remembered). The "Show archived" checkbox is replaced by the Archived entry; below 1024 px the
  sidebar becomes a "Project" select.

### Changed — Weigh, Series, Compare
- Weigh: the next material without an actual amount is highlighted with a "Next" marker, its target is shown
  larger, and its input has the focus when the tab opens; Enter moves on. Progress uses sage. Completion and
  tolerance counts stay separate; snapshots unchanged.
- Series: results have a heading, a sticky header and first column, and **Only columns that change**
  (default on; exports keep all columns).
- Compare: rows are grouped (Sample, Materials — basis, Targets, Reaction outputs).

### Added — personal settings
- Settings → Personal: your name (greeting only), mass unit, default visible table columns. Favourites remain
  in Materials. Everything stays on the device; there is no account.

### Tests
- New `npm run e2e:human`: 8 automated persona walkthroughs (greeting, plain-language target, why-text,
  solved disclaimer and next steps, slider as one undo step, cell flash, interpretation text, fixed/entered
  styles, weigh next-material focus, IPN basis and mass flow, project sidebar and its persistence, your
  materials, series column toggle, reduced motion), axe-core in 4 more views. Existing e2e scripts pass
  unchanged except for one heading rename handled in the app.
- Windows CI upgrade test now installs 1.3.0-rc.1 (run 49223416501) before 1.4.0-rc.1.

## [1.3.0-rc.1] — 2026-12-14 — Release candidate 1 (product design system and UX architecture v2)

No change to the scientific engine (reaction models, solver, network theory). All capabilities of 1.2 remain.
Specification and baseline: [docs/UX_SPEC_v2.md](docs/UX_SPEC_v2.md); before/after screenshots:
`docs/screenshots/v2/baseline/` and `docs/screenshots/v2/after/`.

### Fixed — confirmed defects
- **Series grouping.** Saved series were grouped by their label (`N–H : Epoxide = 1.2`), so one series appeared
  as one group per value. Members now share a stable `seriesId`; the varied quantity (`seriesVariable`) and
  value (`seriesValue`) are stored separately from the name, and the Workspace shows one collapsible group per
  series. Series saved by ≤ 1.2 are migrated on load (ids derived from the parent and variable; formulation ids
  unchanged). Regression tests: `tests/v2-series-records.test.ts`.
- **Series names stated the reference ratio.** Members of a series from "Epoxy–IPDA, N–H/epoxide 0.90" were all
  called "… 0.90 — S0n". The value in the name is now replaced by the member's value at the same precision
  ("… 1.20 — S05"); the series is named with the range ("… 0.80–1.20"). Names without the value get "— S0n".
- **Weighing reported "All materials weighed." with amounts outside tolerance.** Completion (*n of N weighed*)
  and acceptance (*n within ± tol %*) are now counted and shown separately; a record with deviations can only be
  finalized after a review step (optional reason), and a finalized record is read-only until reopened.
- **Lab records were evaluated against the current recipe.** Records now keep a snapshot of the recipe and
  material properties they were weighed from; later edits do not reinterpret them, and the Weigh tab says when
  the recipe has changed since.
- Ledger text said "treated as unreacted" for step-growth reactions without a stated conversion, while the
  ledger (correctly) used complete conversion of the limiting group; the contradictory line is removed.

### Changed — information architecture
- Navigation: **Workspace · Materials · Settings** (was Formulations · Saved Projects · Chemical Library ·
  Settings). Old routes (`#/saved`, `#/home`, `#/weigh/<id>`, `#/screening/<id>`) still resolve.
- **Workspace landing** merges the start page and Saved projects: Quick calculation and New formulation (menu
  with examples), *Continue* (recently opened), search, one formulation table grouped by project / reaction,
  sort by last change / name / sample ID, archive, rename, move to project, duplicate, delete with confirmation,
  multi-select compare. Projects remain optional and can be assigned later.
- **Formulation workspace with tabs** — Recipe / Analysis / Weigh / Series on the same formulation. Sticky
  header with breadcrumb, name, sample ID, project, save state, undo/redo; one primary action (Recipe: *Start
  weighing*), Duplicate and Export, and a More menu (Save version, Version history, Archive, Delete).
- **Recipe**: compact reaction and target lines, 35 px table rows (comfortable density in Settings), status
  directly under the total; default columns Material / Target / Mass / wt % / mmol (meq now optional). A
  three-material recipe fits a 1366 × 768 window at 100 % and 125 % scaling; the IPN example fits at 100 %.
- **Typing an amount over a target asks first** (Replace the target / Keep the target) instead of replacing it
  and offering undo.
- **Multi-network recipes**: subsystem chips (All materials / each network) with a summary of stage, mechanism,
  mass share, ratio and conversion/byproduct assumptions; selecting a network shows its settings and targets and
  dims the other rows.
- **Analysis tab**: key outputs, functional-group balance, composition and mass balance, network predictions,
  assumptions, then traceability and settings folded. Nothing is shown for an unsolved recipe.
- **Weigh tab** replaces the separate weighing page (large inputs, Enter to advance, actual total, actual ratio,
  deviation in g and %).
- **Series tab** replaces the series dialog: full width, saved series of this formulation listed by id,
  optional series name, warning for unsolved samples; each generation is a new series.
- **Compare page** replaces the comparison dialog: wide table with sticky first column, bases g / wt % / mmol /
  meq, grade-aware material matching (library entry + M, EW, purity, groups), targets and ratio rows, only
  differences, CSV/XLSX export.
- Inline message line under the tabs replaces the floating toast.
- Materials page renamed; the property editor states whether a change affects the global entry or only the
  formulation's copy.
- Design tokens: primary #0F766E, ink #142B30, surface #F5F7FA, border #DCE3EA; Inter/system font, 14 px body,
  tabular numbers; shared classes for buttons, chips, tabs, messages and tables. Menus are positioned against the
  window and never taller than the available space.

### Validation
- 165 unit tests; browser e2e (33 steps, axe-core on 12 views), walkthroughs (10 scenarios, interaction counts,
  no horizontal page scroll at 683 / 910 / 1092 px), desktop e2e at 100 / 125 / 150 % scaling, Windows CI
  (upgrade from 1.2.0-rc.2). See VALIDATION_REPORT.md. These are automated checks, not usability studies.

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
