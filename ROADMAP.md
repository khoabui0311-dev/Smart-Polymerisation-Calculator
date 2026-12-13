# Roadmap

## v1.0 (done)

- Chemical library with measured/nominal properties, EW bases, industrial value converters, snapshots.
- Universal linear constraint solver with diagnosis of redundant, contradictory, underdetermined and impossible
  specifications; explicit bases (total, reactive, solids, resin, solvent, retained dry mass).
- 31 reaction models with reaction-dependent functionality; multi-reaction systems (IPN, dual cure).
- Ideal network theory (Carothers, FS, Macosko–Miller pre/post-gel), copolymer composition, living Mn.
- Inverse formulation design workflow, screening series, lab records, versions, exports.
- Reference-case test suite and browser end-to-end test.

## v1.1 — UX redesign (done)

- Four-destination navigation; Quick calculation and Design formulation entry workflows.
- Vertical workspace with spreadsheet table (cell entry, keyboard, paste, lock, undo/redo), readable targets,
  plain-language status, progressive disclosure of analysis and traceability.
- Series created from the formulation; library favourites, recently used, CSV import/export.
- Paste a formulation table from Excel/CSV into the workspace (component matching against the library).

## 1.2.0-rc.1 — release candidate (done)

- Reference cases for nine reaction families (→ *validated*) and twelve practical lab workflows.
- Block paste / row copy, replace material, keyboard-operable dialogs, axe-core audit (0 violations).
- Import/export, backup, persistence and migration round-trip tests.
- Windows desktop app (Electron installer + portable exe) with a Windows CI build.

## 1.2.0 final — after the release candidate

- Run the release candidate on lab Windows PCs; fix what users report (see KNOWN_LIMITATIONS).
- Code signing for the Windows executables (removes the SmartScreen warning), if a certificate is available.
- Reference cases for the remaining *implemented* families (epoxy–acid/phenol/hydroxyl/thiol, thiol–isocyanate,
  aza-Michael, isocyanate–amine, imine, cyclotrimerization, NMP).
- Usability sessions with bench scientists; screen-reader session; Firefox/Safari testing.
- Code splitting (charts and exports loaded on demand); diff view against a saved version.

## 1.3 — physics models (each with its own validity statement and tests)

- Tg mixing rules: Fox, Gordon–Taylor; DiBenedetto Tg(conversion) with user parameters.
- Flory–Huggins mixing and Flory–Rehner swelling → M_c from equilibrium swelling (user χ).
- Unequal reactivity of primary/secondary amine N–H (substitution effect) in Macosko–Miller.
- Copolymer drift visualisation in the UI (engine already has Skeist integration).

## Later / research

- Kinetic models (nth-order/autocatalytic cure, Kamal–Sourour) fitted to user DSC data.
- Cyclization corrections to the gel point (rate-theory / Monte Carlo).

## Out of scope (by decision)

Electronic lab notebook, inventory management, literature mining, AI recommendations or ML, equipment control,
integration with VitriFit/KPA, cloud accounts or paid services.
