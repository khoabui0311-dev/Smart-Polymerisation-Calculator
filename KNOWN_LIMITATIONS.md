# Known limitations — 1.2.0-rc.1

## Not verified in this release candidate

- **Windows execution was verified only by the automated Windows CI run** (`windows-build.yml` on
  windows-latest: build, unit tests, launching the packaged `.exe` with the 8-step desktop smoke test — all pass).
  The installer and the portable `.exe` were built there but not themselves run (the smoke test runs the unpacked
  app that both contain). No person has used it on Windows yet:
  installer screens, shortcuts, uninstall, SmartScreen prompt, high-DPI displays and printing to a physical
  printer are unverified.
- The executables are **not code-signed**; Windows SmartScreen warns on first start.
- No automatic updates: install a newer version over the old one (data are kept).
- Browsers tested: Chromium only (Firefox, Safari and Edge not run; Edge uses the same engine).
- No usability test with lab users and no screen-reader session; accessibility is checked by axe-core rules
  (0 violations in 9 views) and keyboard tests only.

## Scientific scope

- Network predictions are ideal (Flory–Stockmayer / Macosko–Miller): no cyclization, equal reactivity, no
  substitution effects. Observed gel points may deviate from the ideal prediction — earlier or later — because of cyclization, unequal or substitution-dependent reactivity, reaction selectivity and side reactions, phase separation, vitrification and other non-ideal effects. The ideal value is a reference point, not a bound.
- No kinetics, Tg, vitrification, viscosity, pot life, swelling (Flory–Rehner) or mechanical property
  predictions; values that need experiments are labelled *needs experiment*.
- Epoxy–anhydride: stoichiometry only (gel point and network not predicted); etherification not modelled.
- Free-radical and catalog mechanisms (ionic, benzoxazine, bismaleimide, photo-acid/base curing): formulation
  arithmetic and nominal quantities only.
- ROMP/ROP M̄n counts the whole initiator molecule as end group; Đ is never predicted.
- Family-specific reference cases are missing for epoxy–acid/phenol/hydroxyl/thiol, thiol–isocyanate,
  aza-Michael, isocyanate–amine, imine, cyclotrimerization and NMP (status *implemented*).
- Volumes assume additive mixing. Polydisperse oligomers are treated as one species with the average
  functionality. See SCIENTIFIC_METHODS §14.

## Software

- One local database per browser profile / per Windows user; no multi-user sharing or sync (by design).
- The desktop app allows one running instance (a second start focuses the first window).
- JavaScript bundle ≈ 1 MB (not code-split); start-up is still well under a second on a laptop.
- Storage is the browser's local storage (≈ 5–10 MB); a write failure is reported and the previous data
  are kept — export a backup when this happens.
