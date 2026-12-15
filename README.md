# KPA Formulation and Calculation

KPA Formulation and Calculation (formerly PolyLab AI) is a local-first application — a Windows desktop app and a browser version — for designing polymer formulations from **targets** rather than
from masses. You state what you want — batch size, functional-group ratio, molar ratios, mol % substitutions,
catalyst loadings, wt %/phr, solids content, stock-solution concentrations — and a constraint solver computes
every dispensed amount, the mass balance, and the theoretical polymer/network quantities that are valid for the
chosen reaction model.

- **No accounts, no cloud database, no paid API, works offline.** All data stay on your computer (desktop app)
  or in your browser (browser version) and can be exported as a JSON backup.
- **Unknown stays unknown.** The software never invents chemical properties. A calculation that needs a missing
  property is refused with an explanation.
- **Every result is classified** as *exact* (arithmetic), *ideal theory* (idealised model, assumptions stated; measured values can deviate in either direction),
  *empirical* (depends on user-supplied empirical parameters) or *needs experiment* (not predictable).

> KPA Formulation and Calculation is independent of VitriFit and KPA Electrochemistry and does not read or modify those projects.

![Recipe view](docs/screenshots/v3/after/02-recipe-epoxy.png)

## How it works

Three destinations: **Workspace**, **Materials**, **Settings**. In the Workspace, start a *Quick calculation*
(type materials and the amounts you know — mass fractions, moles and totals update as you type) or a *New
formulation* (name, reaction, batch size, or an example), continue recent work, or find saved formulations,
projects (collapsible sidebar) and screening series; your favourite and most used materials are one click from a quick calculation. A formulation opens with four views on the same data: **Recipe** (reaction,
targets and a spreadsheet-like materials table — type in cells, paste rows from Excel, lock values, undo),
**Analysis** (equivalents, composition, network predictions, assumptions, full calculation trace), **Weigh**
(record actual amounts with tolerance review) and **Series** (one-factor screening). Short guide for lab use:
[USER_GUIDE.md](USER_GUIDE.md); design: [docs/HUMAN_CENTERED_DESIGN.md](docs/HUMAN_CENTERED_DESIGN.md) (1.4, current), [docs/UX_SPEC_v2.md](docs/UX_SPEC_v2.md) and [UX_DESIGN.md](UX_DESIGN.md).

## Features

| Module | What it does |
| --- | --- |
| Chemical library | Editable, persistent records with M, Mn, Mw, repeat-unit M, density, purity, solids content, functional groups with nominal or measured counts, equivalent weights (as-supplied vs active basis), AHEW, OH/acid/amine value, %NCO, mmol/g converters, latent catalysts, lot/supplier/source. 42 built-in seeds with formula-derived molar masses. |
| Constraint solver | Linear algebra over the dispensed masses. Mass, volume, moles, equivalents, active mass, solids and retained dry mass on explicit bases (total, reactive, dry solids, resin/rubber, solvent, retained). Detects underdetermined, redundant, contradictory and physically impossible specifications and names the constraints involved. |
| Reaction engine | 31 reaction models (epoxy–amine/anhydride/acid/thiol/phenol/hydroxyl, thiol–Michael/ene/yne/isocyanate, aza-Michael, PU/PUrea, polyester/polyamide with byproducts, vinylogous urethane, imine, NIPU, hydrosilylation, silanol condensation, cyclotrimerization, radical, RAFT/ATRP/NMP/ROP/ROMP, custom A–B). Reaction-dependent functionality (TREN = 6 N–H for epoxy, 3 NH₂ for VU). Multiple reaction subsystems (IPN, dual cure, stages). |
| Network predictions | Carothers, molecule counting, Flory–Stockmayer gel point with f_n/f_w distinction, Macosko–Miller pre/post-gel (Mw, sol fraction, elastically active strands, cycle rank, Mc), optional ideal rubber elasticity, Mayo–Lewis + Skeist drift, living Mn. Gel point ≠ vitrification ≠ full cure is stated everywhere. |
| Series | *Series* tab of a formulation: one-factor series (range or list) with comparison table, optional outputs and charts, CSV/XLSX export; members share a stable series id, names state each member's value, the Workspace shows each series as one group. |
| Weighing and lab records | *Weigh* tab (target, actual, deviation in g and %, tolerance); weighed and within-tolerance counted separately, review before finalizing deviations; each record keeps the recipe snapshot it was weighed from; actual stoichiometry recalculated. |
| Spreadsheet table | Type, paste blocks from Excel (header rows, units and decimal commas recognised; a preview before conflicting or dependent pastes), select and copy cell blocks or rows, one-step undo. Fixed (locked) amounts stay unchanged when the batch size changes. |
| Projects and comparison | Optional project and sample ID; Workspace grouped by project or reaction, search, sort, archive, move, rename; Compare page with sticky first column, g / wt % / mmol / meq, grade-aware material matching and only-differences view. |
| Versioning and data safety | Autosave (also of the cell being edited when the window closes), saved/not-saved indicator, version snapshots with notes, duplicate; backup reminder, storage-use warning, undoable restore/reset; formulations keep property snapshots so they stay reproducible after library edits. |
| Export | Excel (.xlsx), CSV, JSON (reproducible record), printable lab recipe (with actual vs target). |

See [SCIENTIFIC_METHODS.md](SCIENTIFIC_METHODS.md) for equations and assumptions and
[VALIDATION_REPORT.md](VALIDATION_REPORT.md) for the reference cases.

## Windows desktop app

For daily lab use, download from the latest **Windows desktop build** run (GitHub → Actions → *Windows desktop
build* → artifact *KPA-Formulation-and-Calculation-windows* (or the matching visual preview Windows artifact)):

- `KPA-Formulation-and-Calculation-Setup-<version>.exe` — installer (per user, no administrator rights; Start-menu and desktop
  shortcuts; choose the folder), or
- `KPA-Formulation-and-Calculation-<version>-portable.exe` — a single file that runs without installation (e.g. from a USB stick).

No Node.js, Python, account or API key is needed. The app runs fully offline (requests to the internet are
blocked) and stores its data in `%APPDATA%\PolyLab AI` — also for the portable version. Uninstalling keeps the
data; *File → Open data folder* shows where they are. The legacy profile name, backup schema, internal package ID and app origin are retained deliberately so existing data remain accessible after the branding change. Make backups with *Settings → Export full backup*.
The executables are not code-signed. Verify the trusted artifact checksum and follow your institution's IT policy; do not bypass security restrictions.

Build it yourself (on Windows, or on Linux with Wine): `npm ci && npm run desktop:win` → files in `release/`.
`npm run desktop` starts the desktop shell from source; `npm run desktop:dir` builds an unpacked app and
`npm run e2e:desktop` tests it.

## Browser version: install and run

Requirements: Node.js ≥ 20.

```bash
npm install
npm run dev        # development server (http://localhost:3000)
npm test           # unit + reference-case tests (vitest)
npm run typecheck  # TypeScript strict type check
npm run build      # type check + production build into dist/
npm run preview    # serve the production build
npm run e2e        # browser end-to-end workflow test (needs `npm run build` and Playwright + Chromium)
```

## Deploy

`npm run build` produces a static site in `dist/` with relative asset paths, so it can be served from any static
host or sub-path (GitHub Pages, Netlify, an intranet web server, or opened through `npm run preview`). No server
side component is required. Each browser profile has its own local database — export a backup (Settings →
Backup) to move data between machines.

## Project layout

```
src/engine/    calculation engine (pure TypeScript, no UI): units, groups, reactions, coefficients,
               linear algebra, solver, evaluation, network theory, analysis, library, series, templates
src/storage/   versioned local database, validation (zod), migrations, legacy import
src/io/        CSV / XLSX / JSON / printable recipe export
src/ui/        React UI (pages and components)
tests/         vitest reference cases, reaction families, lab workflows, round trips, UX logic
e2e/           Playwright browser workflow test (with accessibility audit) and desktop smoke test
electron/      desktop shell (Electron main process)
build/         app icon (SVG source, PNG, ICO)
.github/       Windows build workflow
```

## Documentation

- [USER_GUIDE.md](USER_GUIDE.md) — short guide for daily lab use
- [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) — what the release candidate does not do or has not verified
- [ROADMAP.md](ROADMAP.md) — milestones and future work
- [PROGRESS.md](PROGRESS.md) — audit, current state, tests run, open issues
- [SCIENTIFIC_METHODS.md](SCIENTIFIC_METHODS.md) — equations, applicability, references, model registry
- [VALIDATION_REPORT.md](VALIDATION_REPORT.md) — reference cases with derivations and results
- [UX_DESIGN.md](UX_DESIGN.md) — usability audit, interaction rules, accessibility; §9 the rc.2 audit (P0/P1/P2 findings)
- [docs/screenshots/rc2/](docs/screenshots/rc2/) — before/after screenshots and the ten walkthrough scenarios
- [CHANGELOG.md](CHANGELOG.md)

## Disclaimer

Predictions are idealised theoretical estimates under the stated assumptions (equal reactivity, no
cyclization, …). They support — and do not replace — experimental characterisation. VOC figures are
formulation arithmetic, not regulatory determinations.
