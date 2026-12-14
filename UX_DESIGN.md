# UX design (v1.1, refined in 1.2; redesigned as UX architecture v2 in 1.3.0-rc.1)

Principle: **complex science inside, simple experience outside.** PolyLab should feel like an intelligent
formulation spreadsheet. The calculation engine was not changed by the redesign; only how it is presented and
operated.

## 1. Usability audit of v1.0 (problems found)

| Problem | Effect on a bench scientist |
| --- | --- |
| Three-column dashboard: collapsible left panel (reaction, constraints), centre table, permanent right results sidebar | Reaction settings and targets were hidden when the panel was collapsed; results competed with the table for width; amount columns were clipped at 1600 px. |
| Every result line carried an EXACT / THEORY / … badge | Visual noise in routine work; the important numbers did not stand out. |
| Constraints shown as equations ("mass of total formulation = 10.000 g", "N–H : Epoxide eq = 1.0000") | Required reading the solver's language to understand one's own recipe. |
| Amounts set through a modal dialog, one material at a time | Slow; no spreadsheet-like entry, no paste, no keyboard flow. |
| No undo | Fear of breaking a working formulation. |
| Purity warnings repeated once per material and solver codes shown as status ("underdetermined", "contradictory") | Warnings were ignored; status did not say what to do next. |
| Seven navigation items, screening as a separate page that needed the formulation to be chosen again | Navigation instead of work. |

## 2. Information architecture

Four destinations: **Formulations · Chemical Library · Saved Projects · Settings**. Scientific methods are
reachable from Settings and from "Calculation details" in every formulation. Series are created from the
formulation itself ("Create series"); the old `#/screening` links redirect.

**Formulations** (home) offers two entry workflows that open the same workspace and the same model:

- *Quick calculation* — no reaction, focus in "Add material". Type materials and the amounts you know;
  mass fractions, moles and totals update as you type.
- *Design formulation* — name, reaction and batch size in one line, then the workspace opens with a
  batch target and a 1 : 1 functional-group ratio target ready to edit.

Moving between them needs no restart: choosing a reaction or adding a target in a quick calculation turns it
into a design; typing an amount in a designed formulation makes it a fixed entry.

## 3. Workspace (vertical, document-like)

1. Name and sample ID (edited in place); Create series · Save version · Export; undo/redo.
2. **Reaction** — one select; "No reaction — physical mixture / dilution" is first. If reactive groups are
   present, matching mechanisms are *suggested* (never selected automatically). Byproduct fate inline.
3. **Targets** — human-readable rows: "Reactive mass 3 g", "NH₂ : AcAc ratio 1.05", "TREN — 30 % of NH₂
   equivalents". "Add target" menu: batch size, reaction ratio, solids content, amount / wt % / mol % /
   molar ratio / share of equivalents / catalyst loading / phr for a material, advanced.
4. **Materials table** (centre of the work) — see §4.
5. **Status** in plain language with one-click actions, **key results** (total, ratio and limiting side, dry
   solids, groups present), and a one-line **assumptions** summary with "Review".
6. Collapsible: **Scientific analysis** (level 2: equivalents, concentrations, gel point, network, polymer
   predictions, chart, model status), **Calculation details** (level 3: properties used, functional-group
   ledger, equations solved with degrees of freedom and raw solver messages, models and references), **Lab
   records**, **Version history**. Open/closed state is remembered.

Result categories remain visible but quieter: unmarked = exact arithmetic; small coloured words "model",
"empirical", "needs experiment" on the other values, with an explanation.

## 4. Spreadsheet interaction

- Click a cell and type: the value replaces the material's own entry (mass, wt %, mmol or volume). Clearing it
  returns the material to "calculated". A cell that is only visited never becomes an entry.
- Enter / ↓ / ↑ move between rows; Enter on the last row goes to "Add material"; Escape reverts; Alt+↑/↓
  reorders rows.
- Paste a column of numbers into a cell to fill the column; paste "name ⇥ amount ⇥ unit" rows into "Add
  material" to add several materials at once (unknown names become new materials with **no** invented
  properties).
- Lock icon: fix a calculated amount at its current value; unlock: return it to calculated.
- Total row: typing a total edits the batch target or, if amounts are entered directly, scales every entered
  amount by the same factor (stated in a notice).
- Columns menu (target, wt %, mmol, meq on by default; volume, M, f, role, wt % of solids, mol % optional),
  mass unit selector, Copy table (TSV).
- Cell states: entered (blue tint, bold), calculated (plain), needs input (amber "enter"), conflict (red).
- Undo / redo of every change (buttons, Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y).

## 5. Messages

| Solver state | Shown as |
| --- | --- |
| empty | "Add the materials of your formulation." |
| solved | "Ready to weigh." |
| underdetermined | "One more quantity or target is needed." + which materials are open + "Set batch size" / "Set ratio" actions |
| ratio target without one of its sides | "Add a material for the N–H : epoxide ratio." |
| contradictory | "Your entered quantities cannot satisfy the target N–H : Epoxide ratio." + conflicting entries highlighted + "Remove …" actions. Entries are never changed automatically. |
| redundant | "A and B describe the same thing. Keep one of them…" |
| impossible | "This would need a negative amount of …" |
| missing data | "Some material data are missing." + which property and which target needs it |

Purity: "3 materials have unspecified purity. Calculations currently assume 100 %." — once, only when moles or
equivalents are used, with links to each material.

## 6. Library

Search by name, abbreviation, CAS, formula or type; All / Favourites / Recently used; star to favourite; CSV
import and export (columns `name, abbreviation, cas, category, formula, mw, mn, density, purity,
solidsContent, groups, supplier, lot, propertySource`; empty cells stay unknown; unknown groups are reported,
not guessed). The material form shows essentials first (name, abbreviation, CAS, type, molar mass or Mn,
formula, density, purity, functional groups); structure, Mw, solids content, AHEW, latent catalyst, supplier and
sources are under "More properties". Only the name is required. New materials can be created from the
workspace without leaving it.

## 7. Series

"Create series" in the workspace: 1 choose what changes (any target or entry; the reaction ratio is the
default), 2 values (evenly spaced or a list), 3 confirm what stays fixed, Generate → comparison table (primary);
choose which calculated properties to compare; chart only on request and only when values vary; save as
linked formulations, export to Excel/CSV.

## 8. Usability targets and what was actually checked

These are design targets, not measured human results. The automated browser walkthrough
(`e2e/workflow.e2e.mjs`) checks that each is possible and counts the steps:

| Target | Automated walkthrough |
| --- | --- |
| Two-component formulation | Quick calculation: 2 searches + 2 typed values, 0 dialogs (≈ 0.25 s automated — not a human timing). |
| Modify a ratio | Edit the ratio field in Targets; recalculates in place. |
| Change batch size | Type a new total in the table. |
| Add a material | "Add material" box in the table, including creating a new material in place. |
| See entered vs calculated | Cell tint/weight and legend. |
| Understand what is missing | Plain-language status with actions (underdetermined, missing side, conflict). |
| Series without navigation | "Create series" dialog in the workspace. |
| Export a recipe | Export menu in the header (print, Excel, CSV, JSON). |

| Paste a block from Excel | Three amounts pasted into the mass column fill three rows (e2e step 26). |
| Copy several rows | Shift+↓ selects rows; Ctrl+C gives tab-separated text (e2e step 26). |
| Swap a material | Row menu → Replace; amount/target kept (e2e step 27). |
| Keyboard-only dialogs | Tab trapped in dialogs, Escape closes, focus returns (e2e step 28). |

### Release-candidate refinements (1.2.0-rc.1)

- Spreadsheet: block paste into editable columns (extra columns counted and reported, negative or non-numeric
  cells refused, rows beyond the table reported); row-range selection and copy; one hint line lists the keys.
- Contextual editing: *Replace with another material…*; the material search shows M/Mn and groups so the right
  grade is picked without opening the library.
- Assumptions stay one line; chemistry warnings that change the interpretation are promoted to it ("Check:"),
  routine notes (no stated conversion, inert additive) stay in the analysis panel.
- Accessibility: axe-core rules (WCAG 2 A/AA) give 0 violations in 9 views; colour contrast of secondary text
  raised; labelled action columns; `<h1>` in the workspace; a valid tab list; dialogs trap and restore focus;
  menus use arrow keys; the combobox exposes its list and active option.

Not done: tests with real users; screen-reader session; browsers other than Chromium.

## 9. Product audit for 1.2.0-rc.2 (polish and bug hunting)

The audit was done by driving the production build in Chromium with scripts (1366 × 768) while looking at the
screenshots as a polymer chemist would. It is a heuristic expert review supported by automation, **not a
usability study with users**. Findings are classified P0 (wrong result, data loss, critical failure), P1
(significant usability or functional defect), P2 (minor). All P0 and P1 findings were fixed; regression tests
were added for each (unit tests in `tests/rc2-*.test.ts`, browser steps in `e2e/walkthroughs.e2e.mjs`).

| # | Class | Finding (before) | Change (after) |
| --- | --- | --- | --- |
| 1 | P0 | Typing a new total rescaled a locked catalyst (DBU 0.1225 → 0.2475 g). | Fixed amounts stay; the others are solved for the new total; impossible totals are refused with a reason. Proportional scaling vs. new formulation under fixed constraints is explained in the notice. |
| 2 | P1 | Paste with a header row shifted every value to the next material. | Header rows recognised; header names pick the columns. |
| 3 | P1 | A focused cell kept a stale number when the formulation became unsolvable. | Cell shows the current state; no stale value is ever displayed as valid. |
| 4 | P1 | *Lock* on a calculated row silently replaced its target (1 phr). | Renamed *Fix*; notice names the replaced target; Ctrl+Z restores. |
| 5 | P1 | Changing the mechanism silently reinterpreted a ratio target. | Notice ("was NH₂ : AcAc and now means N–H : epoxide"); ratios without meaning are removed with a notice. |
| 6 | P1 | Multi-row/column paste applied conflicting or dependent values straight away. | Preview with Now / After paste / resulting status; choose which column to use; one undo step. |
| 7 | P1 | An unconfirmed cell edit was lost on close/reload. | Committed and saved on `pagehide`/`beforeunload`; desktop flushes storage on quit. |
| 8 | P1 | No weighing view; lab records were a table at the bottom of the page. | *Weigh* page: target / actual / deviation / completion, stored as the lab record. |
| 9 | P1 | Duplicate hidden in the ⋯ menu; no way to group by project. | Duplicate and Weigh in the header; Project field; grouping by project / reaction / series. |
| 10 | P1 | Comparison did not show what differs. | Differences highlighted; g / wt % / mmol; only-differences filter. |
| 11 | P1 | No reminder to back up, no storage-use information, restore not undoable. | Backup reminder with snooze; storage use and warning; undo restore/reset; saved/not-saved indicator. |
| 12 | P1 | Gel-point wording claimed real gel points are always later than ideal. | Neutral wording (deviation in either direction, with causes); "ideal theory" marker and legend. |
| 13 | P2 | Rectangular cell selection missing (rows only). | Shift+click / Shift+arrows select cells; Ctrl+C copies the block. |
| 14 | P2 | Names centred and dates long in Saved projects; Sample ID label wrapped. | Left-aligned names, short dates (full date on hover), no wrapping. |
| 15 | P2 | Desktop: Chromium spell-check could fetch dictionaries. | Disabled at session level (the window already had it off). |
| 16 | P2 | Found by the Windows CI at 150 % on a 1024 × 768 screen (683 CSS px): the page scrolled sideways (up to 237 px with the IPN example; 10 px at 910 px = 1366 px screen at 150 %). Cause: visually hidden table labels escaped their scroll containers. | Scroll containers are positioned; no page overflow at 683 and 910 px (regression step in the walkthroughs). |

Checked and found correct (no change needed): decimal commas in cells and pastes; mg / kg units; tiny (µg) and
huge (t) batches use exponent notation; removing a referenced material and undo/redo; quick calculation turned
into a reaction formulation; volume without density is read-only "—"; conflicting targets show "—" masses, not
old values.

Remaining P2 observations (not changed, to avoid widening the scope): the notice toast can briefly cover the
bottom of the table on 768-px-high screens; the Saved-projects table is wide at 1366 px when many columns are
shown; the weighing sheet has no balance (serial/USB) input.

## 10. UX architecture v2 (1.3.0-rc.1)

Sections 2–7 describe the 1.1–1.2 design. From 1.3 the structure is the one in
[docs/UX_SPEC_v2.md](docs/UX_SPEC_v2.md):

- **Three destinations**: Workspace (landing, saved formulations, projects, series, recent work), Materials,
  Settings (preferences, backup, groups, methods, about).
- **The formulation is the document**, with four views on the same state: Recipe (table as the working
  surface), Analysis (outputs ordered key → balance → composition → network → assumptions → traceability),
  Weigh (bench view with separate completion and acceptance, review before finalizing, recipe snapshot per
  record) and Series (full width, stable series id).
- **Action hierarchy**: one primary action per view, two secondary actions, the rest in More.
- **Messages** are inline under the tabs; a question (replacing a target) waits for an answer; scientific
  warnings stay next to the result they concern.
- **Multi-network recipes** use subsystem chips and a summary instead of showing every network's
  configuration at once.
- **Design system**: tokens and component classes in `src/index.css`; compact/comfortable density.

Baseline vs after, interaction counts and initial-viewport checks: UX_SPEC_v2 §8.

