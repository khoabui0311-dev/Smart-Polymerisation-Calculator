# Candidate 2.2.0-rc.4: complete lab records

Continues 2.2.0-rc.3 (`fe8a6c5`, accepted for restricted owner testing) and closes its lab-record backlog. Solver, reactions and
network theory are unchanged. Test results and installer hashes are in the pull request. Synthetic data only.

| Situation | rc.3 | rc.4 |
|---|---|---|
| The bottle weighed has another lot than planned | No field; a free-text note | *Lot used* per material, on screen and in print. A different lot is marked |
| Print a record that holds a mass of a material later removed from the recipe | The mass is missing, without a note | Listed under *Also weighed, no longer in the recipe* |
| Open or print a finalized record from before recipes were kept with records | Targets follow the current recipe, without a note | The same calculation, with a clear warning |
| Two readings of `1e308` g | Both saved; the total reads *Infinity* | Refused as too large. The limit is 1e12 g. Older saved amounts read *too large* in totals |
| Start a record when the local date is not the UTC date | UTC date | Local date |
| A 36-character lot in the recipe table at 150 % | Cut off | Wrapped |

## Stored data

One optional text field was added: `lot` in a weighed amount. The schema version stays 1. Older 2.2 versions keep unknown
fields when they open and save a workspace, so going back does not lose it, but they do not show it.

## Rules

- An empty *Lot used* means not recorded. The planned lot is never copied without a click on *Same as planned*.
- *Lot used* never changes an amount, a target or a result.
- No name is guessed for a removed material: it is given only if the saved versions agree on it.

## Not in this version

- Bottles, receipt, opening and synthesis dates (issue #5).
- Tuning the solver tolerance for the rare consistent recipes that it refuses (audit P2-15).
- Reference cases for further chemistries; code signing.

Regressions: `tests/lab-record-traceability.test.ts`, `e2e/recipe-weighing.e2e.mjs`.
