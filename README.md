# PolyLab AI — Polymer Formulation & Reaction Design Studio

PolyLab AI is a local-first web application for designing polymer formulations from **targets** rather than
from masses. You state what you want — batch size, functional-group ratio, molar ratios, mol % substitutions,
catalyst loadings, wt %/phr, solids content, stock-solution concentrations — and a constraint solver computes
every dispensed amount, the mass balance, and the theoretical polymer/network quantities that are valid for the
chosen reaction model.

- **No accounts, no cloud database, no paid API.** All data stay in your browser (localStorage) and can be
  exported as a JSON backup.
- **Unknown stays unknown.** The software never invents chemical properties. A calculation that needs a missing
  property is refused with an explanation.
- **Every result is classified** as *exact* (arithmetic), *theoretical* (idealised model, assumptions stated),
  *empirical* (depends on user-supplied empirical parameters) or *needs experiment* (not predictable).

> PolyLab AI is independent of VitriFit / KPA and does not read or modify those projects.

## How it works (v1.1)

Open **Formulations** and choose *Quick calculation* (type materials and the amounts you know — mass
fractions, moles and totals update as you type) or *Design formulation* (name, reaction, batch size — then add
materials and targets such as "NH₂ : AcAc ratio 1.05" or "TREN 30 % of NH₂ equivalents"). The materials table
works like a spreadsheet: type in cells, move with Enter/arrows, paste rows from Excel, lock values, undo.
Scientific analysis and full calculation details are one click away. See [UX_DESIGN.md](UX_DESIGN.md).

## Features

| Module | What it does |
| --- | --- |
| Chemical library | Editable, persistent records with M, Mn, Mw, repeat-unit M, density, purity, solids content, functional groups with nominal or measured counts, equivalent weights (as-supplied vs active basis), AHEW, OH/acid/amine value, %NCO, mmol/g converters, latent catalysts, lot/supplier/source. 42 built-in seeds with formula-derived molar masses. |
| Constraint solver | Linear algebra over the dispensed masses. Mass, volume, moles, equivalents, active mass, solids and retained dry mass on explicit bases (total, reactive, dry solids, resin/rubber, solvent, retained). Detects underdetermined, redundant, contradictory and physically impossible specifications and names the constraints involved. |
| Reaction engine | 31 reaction models (epoxy–amine/anhydride/acid/thiol/phenol/hydroxyl, thiol–Michael/ene/yne/isocyanate, aza-Michael, PU/PUrea, polyester/polyamide with byproducts, vinylogous urethane, imine, NIPU, hydrosilylation, silanol condensation, cyclotrimerization, radical, RAFT/ATRP/NMP/ROP/ROMP, custom A–B). Reaction-dependent functionality (TREN = 6 N–H for epoxy, 3 NH₂ for VU). Multiple reaction subsystems (IPN, dual cure, stages). |
| Network predictions | Carothers, molecule counting, Flory–Stockmayer gel point with f_n/f_w distinction, Macosko–Miller pre/post-gel (Mw, sol fraction, elastically active strands, cycle rank, Mc), optional ideal rubber elasticity, Mayo–Lewis + Skeist drift, living Mn. Gel point ≠ vitrification ≠ full cure is stated everywhere. |
| Series | Created from the open formulation ("Create series"): one-factor series (range or list) with comparison table, chart and CSV/XLSX export; series saved as linked formulations. |
| Lab records | Actual weighed masses/volumes/stock concentrations kept separately from the theoretical recipe; deviations and actual stoichiometry recalculated. |
| Versioning | Autosave, explicit version snapshots with notes, restore, duplicate; formulations keep property snapshots so they stay reproducible after library edits. |
| Export | Excel (.xlsx), CSV, JSON (reproducible record), printable lab recipe (with actual vs target). |

See [SCIENTIFIC_METHODS.md](SCIENTIFIC_METHODS.md) for equations and assumptions and
[VALIDATION_REPORT.md](VALIDATION_REPORT.md) for the reference cases.

## Install and run

Requirements: Node.js ≥ 20.

```bash
npm install
npm run dev        # development server (http://localhost:5173)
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
tests/         vitest reference cases and model tests
e2e/           Playwright browser workflow test
```

## Documentation

- [ROADMAP.md](ROADMAP.md) — milestones and future work
- [PROGRESS.md](PROGRESS.md) — audit, current state, tests run, open issues
- [SCIENTIFIC_METHODS.md](SCIENTIFIC_METHODS.md) — equations, applicability, references, model registry
- [VALIDATION_REPORT.md](VALIDATION_REPORT.md) — reference cases with derivations and results
- [CHANGELOG.md](CHANGELOG.md)

## Disclaimer

Predictions are idealised theoretical estimates under the stated assumptions (equal reactivity, no
cyclization, …). They support — and do not replace — experimental characterisation. VOC figures are
formulation arithmetic, not regulatory determinations.
