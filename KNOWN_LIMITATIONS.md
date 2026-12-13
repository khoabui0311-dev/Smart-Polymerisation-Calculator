# Known limitations — 1.2.0-rc.2

## Not verified in this release candidate

- **Windows was verified by the automated Windows CI only** (run 49162111225: tests, packaged app at 100 / 125 /
  150 % emulated scaling, silent install of rc.1 → data → silent upgrade to rc.2 → data kept, silent uninstall
  keeps data, reinstall, portable exe starts). No person has used rc.2 on Windows: the installer wizard screens,
  Start-menu/desktop shortcuts, the SmartScreen prompt, real Windows display-scaling settings (as opposed to
  Chromium's scale switch), multi-monitor setups and printing to a physical printer are unverified.
- **The automated walkthroughs (10 scenarios) are not human usability studies.** They prove that the workflows
  can be completed and give the right numbers; they say nothing about how easy or fast they are for people.
  No usability test with lab users and no screen-reader session were done.
- Only one previous version (1.2.0-rc.1) was tested as an upgrade source; upgrades from 1.0 / 1.1 browser data
  are covered by the migration unit tests only.
- During two Linux desktop test commands, a few HTTPS connection attempts to `redirector.gvt1.com` (Google's
  download redirector used by Chromium components such as spell-check dictionaries) were refused by the
  development sandbox's proxy. They could not be reproduced in isolated runs and their source was not
  determined. The app's pages cannot reach the internet; spell-check is now disabled at session level as well.
- The executables are **not code-signed**; Windows SmartScreen warns on first start.
- No automatic updates: install a newer version over the old one (data are kept).
- Browsers tested: Chromium only (Firefox, Safari and Edge not run; Edge uses the same engine).
- Accessibility is checked by axe-core rules (0 violations in 9 + 4 views) and keyboard tests only.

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
- Storage is the browser's local storage (≈ 5–10 MB); usage is shown in Settings and a warning appears above
  70 % of 5 MB; a write failure shows "Not saved" and the previous data are kept — export a backup then.
- The undo copy for restore/reset holds only the last restore/reset and counts toward storage.
- Weighing has no direct balance (USB/serial) connection; actual amounts are typed.
- Changing the batch size with fixed amounts changes ratios that involve them (e.g. a fixed catalyst's phr);
  the notice says so, but there is no option to keep such a ratio instead.
