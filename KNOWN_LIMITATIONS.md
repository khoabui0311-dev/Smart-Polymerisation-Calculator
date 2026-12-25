# Known limitations — 2.3.0-rc.1

## New in 2.3.0-rc.1

- No person has used this version in a laboratory yet. The checks were automated, plus screenshots.
- The added materials have molar masses from their formulas. Densities are typical values and differ between grades; check them for your lot.
- Three densities from earlier versions differ from the CRC Handbook and were left as they are: BDDA (1.051, CRC 1.105 at 25 °C), ε-caprolactone
  (1.03, CRC 1.076 at 20 °C), m-xylylenediamine (1.032, CRC 1.052 at 20 °C). This changes volumes, not masses.
- A bottle does not count how much is left in it.
- With two networks on a 1366 × 768 screen the total row of the table is one scroll away; the total to weigh also stands above the table.

## Lab records (2.2.0-rc.4)

- *Lot used* does not change the calculation: purity and equivalent weight stay those of the recipe.
- In a finalized record from before recipes were kept with records, the original targets are not known. The record is marked; it cannot be repaired.
- An amount of a removed material has a name only if the saved versions of the formulation agree on one.
- No person has used this version in a laboratory yet.

The sections below were written for 1.4.0-rc.1. Later changes are in `docs/`.

## Not verified in 1.4.0-rc.1

- **Windows was verified by the automated Windows CI only** (tests, packaged app at 100 / 125 / 150 % emulated
  scaling, silent install of the previous release candidate → data → silent upgrade → data kept (1.4: from 1.3.0-rc.1), uninstall keeps data,
  reinstall, portable exe starts; run number in VALIDATION_REPORT.md). No person has used 1.3.0-rc.1 or 1.4.0-rc.1 on Windows:
  the installer wizard screens, shortcuts, the SmartScreen prompt, real Windows display-scaling settings (as
  opposed to Chromium's scale switch), multi-monitor setups and printing are unverified.
- **The automated walkthroughs and interaction counts are not human usability studies.** They show that each
  common task can be done with the stated number of actions and gives the right numbers; they say nothing about
  how easy, fast or pleasant the redesigned workspace is for lab users. No usability test with users and no
  screen-reader session were done. The design targets in docs/UX_SPEC_v2.md were checked by automated
  walkthroughs and by looking at screenshots, not by researchers.

## Design v3 (1.4) — not verified and known gaps

- **The personas are simulated.** The audit in docs/HUMAN_CENTERED_DESIGN.md was a structured heuristic review
  by the developer; no researcher, technician or engineer was observed. Whether the new wording ("Prepare … of
  final dry material"), the cell styles, the Interpretation section or the sidebar are actually clearer for lab
  users is a hypothesis. The `e2e:human` script only shows that each designed behaviour works.
- **Colour.** The palette was checked for WCAG AA text contrast by axe-core; it was not reviewed on real
  monitors, projectors or in print, nor with colour-vision-deficient users. Sage and the warm accent are used
  only as fills and rules with text labels, never as the only carrier of meaning.
- **Initial viewport.** In a 1366 × 768 browser window a three-material recipe and the IPN example show
  targets, all rows, the total and the status. In the desktop app on a 1366 × 768 screen (Linux build, Xvfb) the
  status box is now partly below the fold at 125 % (it was fully visible in 1.3, when it was one line) and at
  150 % the total and status are below the fold. The Windows CI numbers are in VALIDATION_REPORT.md.
- **Ratio slider** range is 0.5–1.5 for values in that range, otherwise 0.5×–1.5× of the value; it is hidden
  below 768 px window width (the numeric field remains).
- **"Your materials"** counts library entries used in formulations; materials created only inside a
  formulation (no library entry) do not appear there.
- **Continue** shows the four most recently opened formulations; the list below still contains them (they are
  not removed, so a project or series stays complete).
- The **Interpretation** section shows the balance and ideal gel conversion for step-growth reactions; chain
  and living models show their predictions in the sections below it only.
- The project sidebar is shown at ≥ 1024 px window width; below, a *Project* select replaces it.

## UX v2 (1.3) — known gaps

- **Initial viewport.** A three-material recipe shows targets, all rows, total and status without scrolling in
  a browser window of 1366 × 768, 1440 × 900 or 1920 × 1080, and in the desktop app on a 1366 × 768 screen at
  100 % and 125 % scaling (Linux build). On the 1024 × 768 Windows CI screen it fits at 100 %; at 125 % the total
  and status need a short scroll, and at 150 % (1024 × 768 or 1366 × 768 screens, ≤ 911 × 512 CSS px) the total and
  status are below the fold. The IPN example (5 materials, 2 networks) fits at 1366 × 768, 100 %.
- **Subsystem view dims, not hides,** the rows of other networks, so keyboard navigation in the table stays
  continuous. Targets that refer to no reaction (e.g. the batch size) are shown in every network view.
- **Per-material weighing tolerance** was not added (one tolerance per record).
- **Compare** aligns materials by library entry and amount-relevant properties (M/Mn, EW, purity, solids,
  groups); two library entries that are chemically the same material are shown as different rows. Theory rows
  are limited to the functional-group ratio and the ideal gel conversion of the first reaction.
- **Series** support one varied target (one-factor) only. Regenerating creates a new series; there is no
  "replace the previous series" action (by design) and no bulk delete other than selecting the members.
- Deleting a formulation from the More menu or the Workspace uses the browser's confirmation dialog.
- The "Continue" list shows formulations opened in this browser profile / on this computer only.
- Only one previous version is tested as a Windows upgrade source per release (1.4: 1.3.0-rc.1; 1.3: 1.2.0-rc.2); upgrades from 1.0 / 1.1 browser data
  are covered by the migration unit tests only.
- During two Linux desktop test commands, a few HTTPS connection attempts to `redirector.gvt1.com` (Google's
  download redirector used by Chromium components such as spell-check dictionaries) were refused by the
  development sandbox's proxy. They could not be reproduced in isolated runs and their source was not
  determined. The app's pages cannot reach the internet; spell-check is now disabled at session level as well.
- The executables are **not code-signed**; Windows SmartScreen warns on first start.
- No automatic updates: install a newer version over the old one (data are kept).
- Browsers tested: Chromium only (Firefox, Safari and Edge not run; Edge uses the same engine).
- Accessibility is checked by axe-core rules (0 violations in 12 + 4 views) and keyboard tests only.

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
