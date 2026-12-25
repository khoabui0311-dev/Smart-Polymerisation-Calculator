# KPA Formulation and Calculation — User guide

A short guide for daily lab use. Equations and assumptions: [SCIENTIFIC_METHODS.md](SCIENTIFIC_METHODS.md).

## 1. Install

**Windows:** run `KPA-Formulation-and-Calculation-Setup-<version>.exe` (installs for your user only, no administrator rights) or start
`KPA-Formulation-and-Calculation-<version>-portable.exe` directly. If Windows shows "Windows protected your PC", choose *More info →
Run anyway* (the files are not code-signed). No internet connection, account or API key is needed.

**Browser:** open the deployed site, or run `npm install && npm run build && npm run preview`.

## 2. Navigation

Three destinations in the top bar:

- **Workspace** — where you start, continue and organise work: recent formulations, every saved formulation
  grouped by project, screening series and lab records.
- **Materials** — the global library of materials.
- **Settings** — personal preferences (your name for the greeting, mass unit, default table columns),
  display (decimals, table density), backup and restore, custom functional groups, scientific methods and
  information about the application. Nothing leaves your computer; there is no account.

Old bookmarks (`#/saved`, `#/home`, `#/weigh/…`, `#/screening/…`) still open the right place.

## 3. The Workspace page

![Workspace](docs/screenshots/v3/after/06-workspace-landing.png)

- **Greeting and entry points** — *Quick calculation* (one click; materials and amounts only, no reaction
  needed), **New formulation** (a small menu: name, reaction, batch size → *Create*, or one of six examples) and
  *Import* (a formulation JSON file).
- **Continue where you left off** — the four formulations you opened most recently, each with its next step
  ("Ready to weigh", "Weighing in progress", "Needs more amounts or targets").
- **Your materials** — your favourites (★ in Materials) and the materials you use most; one click starts a quick
  calculation with that material. **Start from a template** opens an example.
- **Project sidebar** (left; *Hide projects* folds it, and it stays folded) — *All formulations*, each project,
  *No project* and *Archived*. Choosing one filters the list. On narrow windows a *Project* select replaces it.
- **The list** — search (name, sample ID, project, series), group by project, reaction or nothing, sort by last
  change, name or sample ID. A **project is optional**: assign one later in the formulation header or with
  *Move to project…*.
- **A screening series is one group** (layers icon) shared by all its samples, with the varied quantity and each
  sample's value in their own column. *Compare all* opens the samples in one comparison table; *Open series*
  opens the series view of the reference formulation.
- **Selecting** rows (checkboxes) shows a bar with *Compare*, *Move to project…*, *Archive / Restore* and
  *Delete…*. The ⋯ menu of a row has *Open, Duplicate, Rename…, Move to project…, Archive, Delete…*. Deleting
  asks for confirmation; archiving only hides a formulation and is reversible.
- *Import* reads a formulation JSON file.

## 4. The formulation workspace

![Recipe](docs/screenshots/v3/after/02-recipe-epoxy.png)

The header stays visible while you scroll: breadcrumb (Workspace › project › series), name, sample ID,
project, the save state (*All changes saved*), undo / redo, and the actions:

- the **primary action** of the view (in Recipe: **Start weighing**, available once every amount is determined). If the
  calculation had to assume a material value, *n materials to check before weighing* stands below it: it lists the
  assumption, opens each input directly (e.g. *Enter purity of IPDA*), or lets you *Weigh with these assumptions*.
  Nothing is filled in for you;
- **Duplicate** and **Export** (printable lab recipe, Excel, CSV, JSON);
- **⋯ More**: *Save version…* (Ctrl+S), *Version history*, *Archive*, *Delete…*.

Your work is saved automatically all the time; **Save version** is different — it keeps a named snapshot you can
return to.

Four tabs show the same formulation:

| Tab | Use it to |
| --- | --- |
| **Recipe** | define the reaction, targets and materials; the table is the working surface |
| **Analysis** | read equivalents, composition, network predictions, assumptions and the full calculation trace |
| **Weigh** | record what you actually weigh |
| **Series** | make a one-factor screening series from this formulation |

Messages (for example "Pasted 3 values") appear in a line under the tabs and never cover the table. A message
that asks a question — such as replacing a target — waits for your answer.

### Recipe

From top to bottom: reaction, **targets** on one or two lines, the **materials table**, the total, and the
**status** directly under it. Recipe-relevant assumptions (unspecified purity, inferred molar masses) stay
visible below. On a 1366 × 768 screen at 100 % a three-material recipe (and the IPN example) fits without
scrolling; at 125 % the status needs a short scroll.

**Batch.** *Prepare [10] [g] [in total]* is the batch size; the last menu says what the mass refers to. *In total* is
everything you weigh. *Of reactive components* counts only the materials that react; solvent, catalysts and additives
come on top. Dry solids, resin (phr basis) and final dry material (after removal of reaction byproducts such as water)
are also available. The other mass is shown beside it. If you change what the mass refers to, KPA asks whether *the
recipe* or *the number* should stay. You can set both masses (**+ Add target → Batch size**); if they cannot both hold,
both are kept and each *Keep …* button shows what the other one becomes.

**Targets in plain words.** A functional-group ratio keeps its chemical name
(e.g. *N–H : Epoxide ratio*, 1 = balanced). Beside it, an optional **slider** lets you explore (0.5–1.5): the value
is applied when you release it, as one undo step. Typing in the field is always the exact way.

**What the cells mean.**

| Look | Meaning |
| --- | --- |
| white box with a teal bar on the left, bold | **you entered** this value |
| warm (sand) box with a lock | **fixed**: kept exactly when the batch size changes |
| plain figures (briefly highlighted when they change) | **calculated** from your entries and targets |
| dashed amber outline, "needs a value" | this amount is **not determined yet** |
| red outline | this entry is part of a **conflict** |

**The status says what, why and what next.** When something is missing it names it, explains why it is needed
(e.g. "ratios and percentages describe proportions only; one quantity is needed to fix the actual amounts") and
offers a button. When everything is determined it says **Amounts calculated.**, confirms that all targets are
satisfied, and offers *Check the analysis* or *Plan a series*. **Ready to weigh.** appears only if no material value
had to be assumed; otherwise the next step is to check those materials. A solved recipe is consistent arithmetic; it does
**not** predict that the experiment will succeed or that it is safe.

Default columns: Material, Target (when a row has one), Mass, wt % of the total, mmol. The columns button in the
table header adds meq, volume, molar mass, functionality, role, wt % of dry solids and mol % of reactive
components; *Settings → Table density* chooses compact or comfortable rows.

**Entering amounts and targets.** Type in a cell of the table (mass, wt %, mmol, volume). The value you type
becomes an entry (white box, teal bar); calculated values are plain. A row's *Target* column shows targets such
as "30 % of NH₂ equivalents". Add other targets (molar ratio, mol % of a group, catalyst loading, phr, solids
content, stock concentration) with **+ Add target** or from the row menu (⋯).

**Reading the table.** Beside each material stand its functional group with the count per molecule (`SH ×2`) and its role. *meq* gives the
reactive equivalents. *Target* says how the amount is set: a target, *entered*, *fixed* or *calculated*. You can type over a calculated
value with a dotted line; tinted columns are always calculated. More columns: the column button at the top right.

**phr** asks *100 parts of which material(s)?* Tick the resin or rubber; hardener and additives normally stay outside.
The preview shows the reference, the mass to weigh and which materials are recalculated before you *Apply*. The
reference is saved with the recipe and used for all its phr values.

**If the status says something is missing or contradictory**, it names the targets involved and offers
fixes. Ctrl+Z undoes any change.

**Spreadsheet keys.** Enter / ↑ ↓ move between rows · Tab moves to the next field · Shift+click or Shift+↑↓
selects a block of cells, Ctrl+C copies it as Excel text · clicking row numbers (Shift+click for a range) selects
whole rows (material, mass, wt %, mmol, meq) · Alt+↑↓ reorders · Ctrl+Z / Ctrl+Y undo/redo · Ctrl+S saves a
version · Ctrl+P prints the recipe.

**Paste from Excel.** A block of names and amounts pasted into *Add material* creates rows (a header row and a
unit column are recognised; decimal commas work). Numbers pasted into a mass / wt % / mmol / volume cell fill
that cell and the ones below and to the right; a header row such as `Mass  wt%` is skipped and its names pick the
columns. Mass, wt %, mmol and volume describe the same amount, so only one value per material can be entered: if
a paste contains several for one material, if it would replace a target, or if the result could not be solved,
a **preview** shows *Now* and *After paste* and the resulting status before anything changes. *Cancel* leaves
everything as it was; *Apply paste* is one undo step.

**Changing a material.** Row menu ⋯ → *Replace with another material…* keeps the row's amount or target and
swaps the chemical (e.g. MXDA → another diamine). *Properties, stock solution…* edits the copy used in this formulation (the library entry is unchanged).

**Changing the batch size.** Type a new mass in the *Batch* row, or a new total in the *Total* row of the table.
- If nothing is fixed, the recipe is **scaled proportionally**: every amount you entered is multiplied by the
  same factor and all ratios stay.
- Amounts with a closed **lock** icon (click the lock next to a value) are **fixed**: they stay exactly as they
  are, and the other entered amounts are scaled so that the total matches. Use this for a catalyst weighed from
  a stock, a polymer you have a fixed amount of, or a dilution (fix the polymer, raise the total → only the
  solvent grows). Ratios that involve a fixed amount (e.g. catalyst phr) then change accordingly — the notice
  says which amounts were kept.
- If the formulation has a batch-size target (e.g. "3 g reactive"), typing a new mass there sets that target. Typing a
  total in the table then scales the target with the recipe, and the message says so.
- If the fixed amounts alone are larger than the new total, nothing changes and the reason is shown.
- *Fix* on a calculated row turns the current amount into a fixed one (its previous target, if any, is replaced;
  Ctrl+Z restores it).

**Replacing a target by typing an amount.** If you type an amount in a row whose amount is set by a target
(for example DBU at "1 phr"), KPA first asks: *Replace the target* or *Keep the target*. Nothing changes until
you choose.

**Several networks (IPN, dual cure, stages).** With more than one reaction, the Recipe shows the networks as
chips — *All materials*, then one per network — and a summary table: stage, mechanism, **mass weighed** and
**share of the total weighed** (precursors, before reaction), functional-group ratio, and the conversion /
byproduct assumptions. A network-share target reads, for example, *Thiol–acrylate network share of the final dry
material 80 wt%*. The dry composition after solvent and byproduct removal is in Analysis. Choosing a network shows its
reaction settings and its targets only, and dims the rows of the other networks (they stay editable). Networks
with the same stage number are formulated together; different stage numbers are cured one after the other.
The composition alone does not tell whether the networks interpenetrate or phase-separate.

### Analysis

![Analysis](docs/screenshots/v3/after/p2-analysis-interpretation.png)

First the **Interpretation**: total batch and ratio, then per reaction the functional-group balance (two bars in
meq, the limiting group and the excess in %) and the ideal gel conversion (a 0–1 scale marked *ideal theory*:
equal reactivity, no cyclization — real networks usually gel later); the composition (wt % of everything weighed)
and the theoretical mass balance (weighed → minus solvent → minus removed byproduct → retained dry mass). These are
arithmetic or ideal predictions, never measurements. Then, in this order: the functional-group ledger,
composition and mass balance tables,
network and polymerization predictions (only for the chosen chemistry; a stated conversion can be entered here),
model assumptions, then **Calculation traceability** (properties used, equations and solver, models and
references) and **Analysis settings**, both folded. Nothing is shown while the recipe is not solved.

## 5. Reading results

- **Assumptions / Check line** under the results: always visible. *Check:* marks chemistry warnings (for
  example acrylates homopolymerise in thiol–ene, a multifunctional monomer in ROP). *Assumptions* lists
  unspecified purities and inferred molar masses — click *Review* to see and edit them.
- Kinds of values:
  - **unmarked = exact** — arithmetic on your entries and the stated properties (masses, mmol, equivalents,
    wt %, the functional-group ratio, average functionality);
  - **ideal theory** — prediction of an idealised model under its stated assumptions (Carothers, Flory–Stockmayer
    gel point, Macosko–Miller sol fraction, ν_e, M_c). Measured values can differ in **either** direction;
  - **empirical** — uses empirical parameters you supplied (e.g. reactivity ratios);
  - **needs experiment** — cannot be predicted from the formulation (Tg, vitrification, actual conversion…);
  - **measured** — what you weighed (Lab records / Weighing).
- **Bases.** Every ratio names its basis: functional-group equivalents (e.g. N–H : epoxide), moles of molecules,
  mass (wt % of the total, of the reactive part or of the dry/retained part — shown in the target text), or phr
  (parts per hundred parts of the resin/rubber you defined).
- **Gel point.** The Flory–Stockmayer value is the ideal reference. Observed gel points may deviate from it —
  earlier or later — because of cyclization, unequal or substitution-dependent reactivity, reaction selectivity,
  phase separation and other non-ideal effects. A gel point is not vitrification and not full cure.
  Epoxy–anhydride gives stoichiometry only.

## 6. Series (screening)

![Series](docs/screenshots/v3/after/series-results.png)

The **Series** tab: choose what changes between samples (the ratio, a crosslinker share, a batch size…), the
values (evenly spaced or a list), check what stays fixed, optionally name the series, then *Generate series*.
The **Results** table shows each sample's value, status and amounts; its header and first column stay visible
while you scroll, and **Only columns that change** (on by default) hides constant columns (exports keep them all).
Extra calculated properties and charts can be added; unsolved samples are flagged. *Save* stores the samples as one series: they share a series id, each sample's
name states its own value (e.g. "Epoxy–IPDA, N–H/epoxide 1.20 — S05", series "… 0.80–1.20"), and generating
again creates a new series — saved samples are never overwritten. Saved series of this formulation are listed
at the top of the tab with *Compare all* and *Open*. Series made with earlier versions are grouped the same way
after the upgrade; their identifiers are kept.

## 7. In the lab — Weigh

![Weigh](docs/screenshots/v3/after/p3-weigh-next.png)

*Start weighing* (or the **Weigh** tab) shows material, target, a large input for the actual amount, deviation
in grams and %, and whether it is within the tolerance (default ±1 %, can be changed). The **next material** to
weigh is highlighted ("Next", larger target) and its input has the focus when the tab opens; Enter moves to the
next material. Two counts are shown separately: **weighed** (n of N) and **within tolerance**. When everything is
weighed and within tolerance, *Finalize record*. If something is outside the tolerance, KPA says which
materials; correct them, or **Review deviations…**: the list of deviations, an optional reason (for example an
intentional excess), then *Finalize with these deviations*. A finalized record is read-only (*Reopen for
correction* if needed).

**A reading that is not a mass of 0 or more** (such as `-5` or `1o.5`) is not saved, and neither is a tolerance that cannot be read or is empty. It stays in the field, marked *Not
saved*, also after a reload or a change of tab; *Keep saved …* or Esc brings back the recorded value. The record cannot be
finalized until it is corrected or discarded. The same holds for the table in *Record details*, and *Paste masses column*
takes over nothing if one line cannot be read (a blank line leaves its material unchanged).

**Lot and supplier.** The next material shows its planned lot and supplier from the recipe of this record, or *unknown*.
Type the lot you read on the bottle in **Lot used**, or press *Same as planned*. An empty field means *not recorded*; the planned
lot is never taken over by itself. A different lot is marked, and does **not** change the calculation: purity and equivalent
weight stay those of the planned lot. *Lot used* can be corrected for every material in *Record details* and is printed with the
record. Assumed values (e.g. purity not stated) are named at the top of the tab.

The actual total and the functional-group ratio from the actual amounts are shown. Each record keeps a copy of
the recipe — targets and material properties — as it was when the record was started. Editing the formulation
later does not change how old records are evaluated; the Weigh tab says when the recipe has changed since and
offers a new record. *Record details and results from the actual amounts* holds operator, date, conditions,
notes, volumes and stock concentrations, a print of the record, and the results recalculated from what was
weighed. The theoretical recipe is never changed by weighing.

## 8. Comparing formulations

![Compare](docs/screenshots/v3/after/09-compare.png)

Select two or more formulations in the Workspace and click *Compare*, or *Compare all* on a series. The
comparison is one table, grouped into Sample, Materials (with the basis), Targets and Reaction outputs: rows are sample information, materials, total, functional-group ratio, targets and
selected theory outputs; columns are formulations; the first column stays visible when you scroll sideways.
Choose the basis — mass (g), wt % of total, mmol or reactive equivalents (meq); a table never mixes bases.
Materials are matched by their library entry and grade: the same material with a different molar mass,
equivalent weight, purity or groups gets its own row ("grade 2"). *Only rows that differ* hides the rest;
*CSV* / *Excel* export the table.

## 9. Materials

A searchable table of the global library: name and abbreviation, type, molar mass (or Mn), density and
functional groups. Search by name, abbreviation, CAS or type; star favourites; recently used materials appear first in *Add
material*. *New material* asks for essentials only (name, molar mass or Mn, functional groups); *More
properties* holds EW, AHEW, OH value, %NCO, density, purity, solids content, stock solution. Leave unknown
values empty — KPA never guesses them and tells you when one is needed. *Import / export* reads and writes
CSV (Excel-compatible, also `;`-separated with decimal commas).

**Library entry versus the copy in a formulation.** Each formulation keeps its own copy of a material's
properties. Editing an entry in Materials never changes saved formulations; editing *Properties* from the Recipe
table (click the material name) changes only that formulation. When a library entry has changed since it was
added, the Recipe offers *Compare with the library…*: it lists each differing property, old → new. The recipe keeps its values
unless you choose a material there and apply; Ctrl+Z undoes it. A material that is not in the library can be created
directly from *Add material* (type its name → *Create new material*).

## 10. Your data and backups

Everything is saved automatically on this computer (desktop app: `%APPDATA%\PolyLab AI`, shown by *File → Open
data folder*) or in this browser (browser version). Uninstalling the desktop app keeps the data; clearing
browser data deletes the browser version's data.

The header shows **Saved on this computer / in this browser**, or **Not saved** in red if storage failed (then
export a backup at once). Closing the window saves the value you were typing.

**Make a backup regularly:** *Settings → Export full backup (JSON)*. KPA reminds you on the overview pages
when formulations changed and no backup was made for a week (or ten formulations changed); *Remind me in a week*
snoozes it. Settings shows how much of the ≈ 5 MB local storage is used and warns above 70 %.
*Restore from backup…* replaces the current data after confirmation (a file from a newer application version is
refused, nothing is changed). Restore and *Reset* keep the previous data: *Undo restore/reset* puts them back. Single
formulations can be exchanged as JSON (*Export → JSON*, *Workspace → Import*).
