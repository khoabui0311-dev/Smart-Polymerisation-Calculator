# Candidate 2.3.0-rc.1: new screens and material database

Follows the design that the owner approved on 2026-12-25. Continues 2.2.0-rc.4 (`b105b8e`). The equations are unchanged. Test results and
installer hashes are in the pull request.

| Before | Now |
|---|---|
| 42 materials; one source text per material | 193 materials; each value says where it is from |
| Lot is a text field | Lots with the values of their certificate; bottles with received, opened and use-by dates and place |
| Import from CSV | Also from Excel, with a template and a preview |
| Workspace with sidebar, shortcuts, cards and list | One list of recipes, filtered by project and status |
| Builder and Spreadsheet views of a recipe | One table with M, equivalent weight, f, mass, volume, wt %, mmol and meq; key results below |
| "20 %" of a material: basis only in the label | The dialog asks what it is a share of and shows the mass for each basis |
| Analysis: results first, traceability in a separate fold | Each result with its arithmetic, its model and how far to trust it |
| Weighing in a table | One material at a time, or the table |

## Stored data

Optional fields were added: the source of a value, bottles of a material, and the bottle of a weighed amount. The schema version stays 1.
New built-in materials are added to an existing library. Entries that you have are not changed.

## Rules

- Molar masses are computed from formulas. A density is stored only with its source. An unknown value stays unknown.
- The bottle or lot that was used is never assumed.
- Saved recipes and records keep their own copy of the material values.

Regressions: `tests/material-database.test.ts`, `tests/workings.test.ts`, `tests/share-basis.test.ts`, `e2e/`.
