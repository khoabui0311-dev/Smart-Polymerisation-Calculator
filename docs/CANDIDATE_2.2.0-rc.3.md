# Candidate 2.2.0-rc.3: quantities from the field to the disk

Combines the data-integrity work (#10), recipe and weighing (#12), recipe setup (#13) and 7-day CI artifacts (#14), and closes
the gaps found in their reviews. No calculation method, stored field or layout is new. Test results, CI and installer hashes are
in the pull request, because they belong to an exact commit. Synthetic data only.

## What was wrong (reproduced on #13 with #14 merged)

| Step | Before | Now |
|---|---|---|
| Weigh, unit kg, type `1e308` | Stored as `null` without a message; after a reload the page of that recipe is blank | Refused after conversion to g, named in the field; the saved mass stays |
| Record details, a volume whose mass is not finite; a series value too large in g | Accepted | Refused; no sample of the series is generated |
| Batch size 5 g, choose kg | 5 kg to prepare | 0.005 kg, the same mass |
| Material dialog and *Other target (advanced)*: choose another unit for an amount that is set | The number stays, the amount changes | The amount stays exactly the same. A number typed in the dialog stays as typed, and the change is shown before *Apply* |
| Tolerance `5e`, empty | 0 % | Refused and named; the record cannot be finalized until it is corrected or the saved one is kept |
| Tolerance `0,5` | **5 %**, because the number field dropped the comma | 0.5 % |
| Batch size shown in another unit after weighing started | "The recipe was edited" | No message; targets unchanged |
| Upgrade test on Windows, since #12 | Waits for new wording in the old version and would always fail | Seeds the old version with a finalized record and compares it after the upgrade and after a rollback |

## Rules

- A number that is not finite is refused in the field after conversion, and again before anything is written, anywhere in a recipe,
  its saved versions, its lab records and their frozen recipes. What was stored before stays.
- **Damaged data from earlier versions** (a target, weighed amount or tolerance stored as `null`) no longer opens silently. The
  recovery screen names every such entry. A copy without those entries opens only after confirmation. No number is put in their place, and
  the original is kept byte for byte. The desktop file check has the same rules; restoring a backup asks in the same way.
- Choosing a unit never changes an amount. Typing a number does.
- In both target dialogs the number shown is the number applied, also after another way to set the amount was tried. Text that is
  not a number leaves nothing to apply.

## Limits

- A workspace with one damaged reading now stops at the recovery screen as a whole; before, only that recipe's Weigh page was blank.
- Masses that are finite one by one can still add up to more than a number can hold; the total then reads *Infinity*. Nothing is lost.
- The automatic copy from before a restore is not repaired if it is damaged: *Undo restore* refuses and leaves it unchanged.
- A finalized record from which a `null` mass was left out stays finalized, without that mass. Reopen it to enter one;
  the recovery screen says so. If a volume was stored too, the mass is calculated from it.

## Backlog (not changed here)

- A field for the lot actually weighed (needs a decision on the stored format). The bench view says that it is not recorded.
- G2 of the #13 review: a very long lot is cut off in the table at 150 %.
- The printed record does not list a mass kept for a material that was later removed (records from before recipe snapshots); the
  screen does.

Regressions: `tests/quantity-integrity.test.ts`, `e2e/quantity-integrity.e2e.mjs`, `e2e/desktop.e2e.mjs`, `e2e/desktop-data.e2e.mjs`.
