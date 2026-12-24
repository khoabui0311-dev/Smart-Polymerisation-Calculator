# Recipe preparation and weighing: clearer and safer (UX draft)

Baseline: `25a81bfdac977806fe6f3b55b6476d3418124d78` (PR #10). Interface and workflow only: `src/engine`, `src/storage`,
`src/io`, `electron`, the lockfile and the workflows are unchanged. Synthetic data only.

## Reproduced on the baseline

| # | Problem | Seen on `25a81bf` |
| --- | --- | --- |
| 1 | Refused reading in the weighing table | `-5`, `abc`, `Infinity`, `1e999` after 10 g: the text stays with no message, 10 g stays saved, and the record can be **finalized as within tolerance with "-5" on screen** |
| 2 | Same reading in *Record details* | `-2` is **saved** as the mass |
| 3 | *Paste masses column* | a bad line is skipped without a message; a blank line shifts every later mass to the wrong material |
| 4 | Passing through a field (Tab) | a mass recorded by volume is replaced by a mass rounded to 10 digits |
| 5 | Readiness | "Ready to weigh." with the purity of all three materials unknown |
| 6 | Library values | one click replaces the pinned values, with no preview |
| 7 | Lot and supplier | not shown at the bench |
| 8 | Reload | the Weigh tab says "The recipe was edited" although it was not (the comparison depends on the order of stored keys) |

## Behaviour now

- **Readings.** Only a mass of 0 or more is saved. Other text stays in the field, marked, next to the saved reading; it
  survives a reload and a change of tab (session storage, not the database) and blocks finalizing. Enter stays on it, Esc
  restores. An untouched field never writes. Deviations and the actual ratio are hidden while a reading is not saved.
- **Removed materials.** One rule (`shownUnsaved` in `src/ui/readings.ts`) decides what is marked, what the message names and
  what stops finalizing: only a text that has a field in the record counts. The text of a removed material, or of a stock
  concentration that no longer applies, does not block; undoing the removal shows it again. In a record from before recipe
  snapshots, a mass recorded for a material that was removed later is kept and shown below the total, not counted in it
  (before, on the baseline too, the next saved reading dropped it).
- **Readiness.** The solved status is "Amounts calculated."; "Ready to weigh." needs, in addition, that no material value
  was assumed (`inputChecks` in `src/ui/friendly.ts`, a subset of the existing assumptions). Otherwise a list under *Start
  weighing* opens each input. Going on stays one click and stays marked as an assumption at the bench.
- **Lots.** The next target shows the planned lot and supplier from the frozen recipe of the record, or *unknown*.
- **Library values.** Old → new per property, nothing chosen in advance, applied per material, one undo step.

## Limits and decisions left to the owner

- **The schema has no field for the lot actually weighed.** The view says so and opens the record notes. A real field needs a
  schema decision.
- Which unknown purities change the masses is not worked out per material: the existing rule (a recipe that uses moles,
  equivalents or active mass) is kept, so a solvent can be listed although it has no effect.
- An invalid tolerance still becomes 0 %, as on the baseline. This only makes the check stricter.
- After closing the browser tab or the desktop app, an unsaved text is gone and the saved reading is shown.
- Automated checks, not a study with users.

## Backlog (optional review findings, not fixed here)

Both were fixed later, see `RECIPE_SETUP_UX.md`.

- After *Paste masses column* in one record, its result message is still shown when another record is selected. No value is affected.
- *Enter purity*: a text that is not a purity (`abc`, `-5`) closes with *Save material* without a message. The purity stays
  unknown and flagged. Older field behaviour.

Screenshots at 1366 × 768 with 100, 125 and 150 % equivalent scaling: `docs/screenshots/recipe-weighing/before` and `after`.
Regressions: `tests/weighing-ux.test.ts`, `e2e/recipe-weighing.e2e.mjs`.
