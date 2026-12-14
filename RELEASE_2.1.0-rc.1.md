# PolyLab AI 2.1.0-rc.1 — Release candidate scope

This candidate consolidates the verified Builder lineage plus the new Theory & Methods workflow.
Release qualification is tied to the exact candidate commit and its successful Visual preview validation
run; this document does not assert that a pending run has passed.

## Included

- Explicit molecular, functional-group and weighed-mass composition ratios; compact material target management.
- Searchable multifunctional material library, grade and lot details; industrial equivalent-weight support.
- Formulation-specific processing fate, retained liquid and final-material mass targets.
- CuAAC, furan–maleimide Diels–Alder and opt-in mixed-amine NIPU models; mixed radical thiol–ene
  network predictions withheld when out of scope.
- Analysis-first ideal gel conversion, active strand and junction density, apparent Mc, residual side-site
  amounts with conversion-basis switching that preserves reaction extent.
- Dedicated Theory tab, searchable methods, engine-backed teaching examples and contextual Explain links
  from Analysis. References and applicability are visible in the application offline.
- Existing native JSON backup/restore and undo; previous installer upgrade path.

## Deliberately deferred

- Live file-backed database, shared/cloud synchronization, conflict resolution. The working database is
  still local application storage, with manual native backup/restore snapshots.
- Remaining reaction families beyond the current registry; experimentally validated selectivity and kinetics.
- Species-resolved staged group inventory and coupled network predictions for arbitrary IPNs/dual cures.
  Residual highlights refer to independent subsystem feeds; they must not be added for shared populations.
- Measured gel-only Mc, swelling/evaporation, actual conversion, Tg and vitrimer relaxation predictions.
- Code signing; release is a Windows x64 research preview, not a certified commercial product.

## Release gate

Require successful type check, all unit/regression tests, production build, automated browser workflows
and accessibility checks, Windows installer and portable launch, 100/125/150% display scaling,
actual prior-version upgrade with persisted data, uninstall/reinstall with data retained, and SHA256
manifest. Publish only artifacts of the exact accepted commit; do not rename a 2.0 preview as 2.1.
Automated checks are not a human usability study or experimental validation of real polymer networks.

## Installation

Download the Windows artifact from the successful workflow run, extract the archive, and use
PolyLab-AI-Setup-2.1.0-rc.1.exe or PolyLab-AI-2.1.0-rc.1-portable.exe. Back up research data first.
The installer is unsigned and Windows may display a publisher warning; verify SHA256SUMS.txt against
the trusted artifact before use.
