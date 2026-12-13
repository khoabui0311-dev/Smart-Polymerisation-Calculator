# Roadmap

## v1.0 (done)

- Chemical library with measured/nominal properties, EW bases, industrial value converters, snapshots.
- Universal linear constraint solver with diagnosis of redundant, contradictory, underdetermined and impossible
  specifications; explicit bases (total, reactive, solids, resin, solvent, retained dry mass).
- 31 reaction models with reaction-dependent functionality; multi-reaction systems (IPN, dual cure).
- Ideal network theory (Carothers, FS, Macosko–Miller pre/post-gel), copolymer composition, living Mn.
- Inverse formulation design workflow, screening series, lab records, versions, exports.
- Reference-case test suite and browser end-to-end test.

## v1.1 — validation depth and usability

- Family-specific reference cases for every *implemented* step-growth model → *validated*.
- Paste a formulation table from Excel/CSV into the workspace (component matching against the library).
- Accessibility pass (label association, focus order, keyboard-only use of the table and dialogs).
- Code splitting (charts and exports loaded on demand).
- Side-by-side comparison of a formulation with a saved version (diff view).
- Library import/export as CSV.

## v1.2 — physics models (each with its own validity statement and tests)

- Tg mixing rules: Fox, Gordon–Taylor; DiBenedetto Tg(conversion) with user parameters.
- Flory–Huggins mixing and Flory–Rehner swelling → M_c from equilibrium swelling (user χ).
- Unequal reactivity of primary/secondary amine N–H (substitution effect) in Macosko–Miller.
- Copolymer drift visualisation in the UI (engine already has Skeist integration).

## Later / research

- Kinetic models (nth-order/autocatalytic cure, Kamal–Sourour) fitted to user DSC data.
- Cyclization corrections to the gel point (rate-theory / Monte Carlo).
- Optional desktop packaging (installable PWA).

## Out of scope (by decision)

Electronic lab notebook, inventory management, literature mining, AI recommendations or ML, equipment control,
integration with VitriFit/KPA, cloud accounts or paid services.
