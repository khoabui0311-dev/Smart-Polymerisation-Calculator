# Recipe setup: batch size, phr reference, series button

Baseline: the accepted recipe-and-weighing UX, commit `97c174a297394dc7c814afca97fdc2388e097fd4`. Interface only: `src/engine`,
`src/storage`, `src/io` and `electron` are unchanged, and so are the file format, the constraints and their meaning. Synthetic examples only.

## What was wrong (reproduced on the baseline)

| # | Where | What happened |
|---|---|---|
| 1 | *Prepare 3 g of reactive components* and, elsewhere, *Total batch mass* | Two editors for two different masses. Typing 10 in the second one changed the first to about 10 g without saying so. *Add target → How much to prepare* added a second, look-alike row with an invented 10 g |
| 2 | Basis menu of the batch target | Changing *reactive* to *in total* kept the number and changed the recipe (thiol example: 5.05 g → 5.00 g to weigh) without a message |
| 3 | *New formulation* | *Batch* meant reactive mass or total mass, depending on whether a reaction was chosen, and did not say which |
| 4 | phr in a recipe with reactive materials | The recipe was blocked with a pointer to *Advanced settings*. That is in *Analysis*, which shows nothing while the recipe is blocked, so it could not be reached. Way out: undo, set the reference in Analysis, then add phr again |
| 5 | *Generate series* | After typing *To*, or when the list of values wrapped to a second line, leaving the field moved the button by 20 px between mouse-down and mouse-up: the first click was lost. The keyboard (Tab, Enter) worked |

## Meanings and existing constraints (not changed)

A batch size is one constraint: a mass on a basis. The engine already had all of these:

| Basis | What it counts |
|---|---|
| total | everything weighed, with solvent, catalysts and additives |
| reactive | materials with a reactive role only; everything else comes on top |
| solids, resin, retained | dry solids; resin / rubber (the phr reference); final dry material after loss of by-products |

Several can be set together; the solver uses all of them and reports a contradiction if they cannot all hold.

phr is parts per 100 parts of a stored list of reference materials. A polymer-only recipe uses its polymers by default. A recipe with
reactive materials is blocked until a reference is confirmed, and also if a material is in its own reference.

## What it does now

**One *Batch* row** (Builder and Spreadsheet): *Prepare [mass] [unit] [basis]*, with the other mass shown beside it.

- Total and reactive mass stay separate targets. One, both or neither can be set.
- Without a batch target, a new mass scales the entered amounts; locked amounts stay. A batch target on another basis that is scaled
  too is named in the message with its old and new value.
- Changing the basis asks what to keep: *the recipe* (the number is converted) or *the number* (the recipe changes). Nothing changes before that.
- An additional batch target starts empty. No mass is invented.
- Two targets that cannot both hold are both kept. The message says why, and each *Keep …* button shows what the other mass becomes.
- *New formulation* states the basis and lets you choose it. The defaults are as before.

**phr asks for its reference in the same dialog.** Nothing is preselected unless the recipe already has a reference (or is polymer-only, the
existing rule). Before *Apply*, a preview shows for example *5 g TREN per 100 g TMP-AcAc*, the reference mass, the mass to weigh and every
material that is recalculated. Target and reference are one undo step. If a stored recipe is blocked, the message opens this dialog.

**Series.** Values follow the typing, so leaving a field no longer moves the button. Errors appear below it.

**Also.** The paste result is cleared when another record is selected. An unreadable purity (`abc`, `-5`) is named and *Save material* waits for
a correction; the same holds for other unreadable numbers in that form. Messages wait while a mouse button is down, so they cannot move a control under a click.

*Add material* no longer closes its list when you leave the field and return within 0.15 s; this was also why `e2e/human.e2e.mjs`
failed now and then, on the baseline too.

**Layout.** The header has two rows, and settings and material groups use the full width.

## Before and after

| Measured | Before | After |
|---|---|---|
| Header height, 1366 × 768 | 118 px | 77 px |
| Top of the recipe table, Builder, 1366 × 768: thiol / VU / epoxy / RAFT / rubber / IPN | 690 / 725 / 646 / 602 / 642 / 992 px | 548 / 486 / 438 / 446 / 573 / 755 px |
| Top of the table, VU, 125 % (1093 × 614) and 150 % (911 × 512) | 788 and 788 px | 514 and 677 px |
| Spreadsheet, 1366 × 768 (IPN: unchanged) | 311 px | 274 px |
| Clicks to set TREN to 5 phr of TMP-AcAc | 10, if you know to set the reference first; otherwise a dead end | 5 |
| Mouse clicks on *Generate series* after typing *To* | 2 | 1 |
| Weigh the epoxy example, 3 readings, to *Finalize* | 2 clicks, readings by Enter | the same |

At 150 % the table still starts below the first screen in Builder (512 px high), and so do the rows of the IPN example at 100 %. *Spreadsheet* shows them earlier.

Screenshots of the same steps: `docs/screenshots/recipe-setup/before` and `after` (100, 125 and 150 % equivalent of a 1366 × 768 screen).
Regressions: `tests/recipe-setup.test.ts`, `e2e/recipe-setup.e2e.mjs`.

## Limits

- The *Total* cell of the table can still be edited, as in a spreadsheet. It is the same total mass as in the *Batch* row, not another setting.
- A message that appears because of an edit, such as two batch sizes in conflict, still moves what is below it.
- The resin list in *Analysis → Analysis settings → Advanced settings* still exists and edits the same stored reference.
- Automated checks, not a study with users. The Windows and packaged desktop versions were not run.

## Backlog

- Builder material rows: the accessible name does not contain the displayed mass (axe `label-content-name-mismatch`; the same on the baseline).
