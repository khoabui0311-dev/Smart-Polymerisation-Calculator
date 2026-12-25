# DATA-INTEGRITY-01: R2-1 and ambiguous record identity

Baseline `518a263db28a6ab3a7670791d4fe38eaf9adfae6` (PR #9). Evidence: issue #3, comments 7761033316 (D2) and 7769914211 (D3).
Submitted for independent review; not an approval, merge or release. Schema version, storage key, appId, units, reaction
models, manifest, lockfile and workflows are unchanged.

## 1. R2-1: zero-forced amount reported as contradictory

The first version (`f89a34d`) applied the zeros only after the consistency verdict, so a recipe with a redundant but
consistent target was still refused in some orders (review 7985025051). The zeros now come first.

| | |
|---|---|
| Cause | An amount forced to 0 came back as ~7e-15 g. That looked like a conflict, either with a redundant target during elimination or in a residual check scaled by the same 7e-15 g. |
| Fix | `src/engine/solver.ts`: find zero-forced lines from the signs of the original rows (never from a computed size), and analyse the rows again with them eliminated first. A contradiction is withdrawn only if it disappears with exact zeros and **every** original row certifies (or the masses are negative, reported as impossible). Rank is taken from the original rows, so an underdetermined recipe stays underdetermined. |
| Unchanged | Certificate tolerance 1e-8, rank, redundancy, negative-amount and underdetermined logic, `linalg.ts`. |
| Tests | `tests/r2-1-zero-constraint.test.ts`: analytic masses, 3 variants × 6 batch scales × 36 row/column orders; conflict, trace, infeasible, underdetermined and phr controls. With a redundant target: 100 g / 33.3 wt% / 66.7 wt% / 0 g, 0.3 / 0.1 / 0.2 / 0 g and 297 two-decimal splits, each in all 24 orders. |

**For reviewer decision.** The audited self-ratio (`DGEBA : DGEBA = 1.629`) is now solved with 0 g in all 36 orders. The
baseline solved it in 34 of 36 and the audited 7384e5d solved it too. Algebraically `0 = k × 0`; as a quotient it is
undefined. The app shows a zero-amount warning. Refusing it would be a new rule and is not part of this change.

**Not changed: redundant rows without a zero.** An overdetermined recipe can still be refused because of roundoff in
`linalg.ts`, with or without a zero line. In 60,000 random recipes every remaining refusal also occurred with the zero
lines removed. It fails closed and is outside this change.

**Not changed: traces.** Without any zero line, an amount below about 3e-9 of the batch (1e-6 g in 333 g) is still refused in some
row orders (2 of 36 there, 4 of 36 from 3.3 kg). It fails closed and is the same on the baseline.

## 2. Ambiguous IDs and finalized records

| Defect on the baseline | Now |
|---|---|
| Duplicate lab-record IDs, weighed amounts, version numbers and IDs inside snapshots were accepted; editing a draft also changed a finalized record | Refused at load, save, restore, undo and import, in browser and desktop, with the source bytes unchanged |
| An invalid formulation file was shown as imported, then failed to save | Checked and saved first, shown only after that |
| A finalized record was editable under "Record details" | Read-only until "Reopen for correction" |
| Undo of a recipe edit, or restoring a saved version, dropped records finalized in between (undo also dropped versions saved in between) | Both change the recipe only |
| Finalizing a record from before recipe snapshots left it open to reinterpretation | The reviewed recipe is stored on finalizing |

### Recovery ("Open repaired copy…", always confirmed, with a list of changes)

- **Kept with a new ID**: materials, formulations, custom groups, targets, lab records. No amount, date, status or property changes.
- **Set aside, never guessed**: a recipe in which lines, reactions, weighed amounts or version numbers are ambiguous. It stays in the preserved original only.
- **Material links** follow the line's own material name if exactly one candidate matches; otherwise the link is removed. The line keeps its material data.
- **Browser**: the exact source text is stored under a new key and verified before the live key is replaced. If there is no room, nothing changes. Settings can export it.
- **Desktop**: the refused file is only read. The copy is created in another folder.
- Offered only when ambiguous IDs are the only problem. Corrupt or newer-schema data behave as before.

## 3. Limitations

- Browser recovery needs room for a second copy, so it fails closed above roughly half the storage quota. Export still works.
- The preserved original keeps using browser storage; there is no button to delete it.
- One ambiguous old snapshot sets the whole recipe aside.
- A browser undo copy with ambiguous IDs is refused with a message, but the next restore or reset replaces it, as before.
- Records finalized before this change without a recipe snapshot still follow later recipe edits. Only records finalized from now on are protected.
- A finalized record can still be deleted, after a confirmation that names it as finalized.
- Two tabs open at once were not tested.
- CSV import still skips repeated IDs with a note (D3 left this policy to the owner).
- "Record details" has form fields without accessible labels, as on the baseline. Not changed here.

## 4. Reproduce

```
npm ci && npm run typecheck && npm test && npm run build
npm run e2e && npm run e2e:walkthroughs && npm run e2e:human
node e2e/data-integrity.e2e.mjs            # E2E_DIST=<build of 518a263> shows the baseline
npm run desktop:dir && xvfb-run -a npm run e2e:desktop
```
