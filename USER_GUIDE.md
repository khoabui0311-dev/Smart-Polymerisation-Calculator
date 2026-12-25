# KPA Formulation and Calculation — User guide

A short guide for daily lab use. Equations and assumptions: [SCIENTIFIC_METHODS.md](SCIENTIFIC_METHODS.md).

## 1. Install

**Windows:** run `KPA-Formulation-and-Calculation-Setup-<version>.exe` (installs for your user only, no administrator rights) or start
`KPA-Formulation-and-Calculation-<version>-portable.exe` directly. If Windows shows "Windows protected your PC", choose *More info →
Run anyway* (the files are not code-signed). No internet connection, account or API key is needed.

**Browser:** open the deployed site, or run `npm install && npm run build && npm run preview`.

## 2. Navigation

- **Recipes**: the start page. All recipes, projects and series.
- **Materials**: the library of materials, with the source of each value, and the lots and bottles in your lab.
- **Help and theory**: the equations and models.
- **Settings**: display, backup and restore, custom functional groups. Nothing leaves your computer; there is no account.

Old bookmarks (`#/saved`, `#/home`, `#/weigh/…`, `#/screening/…`) still open the right place.

## 3. Recipes

![Recipes](docs/screenshots/v4/recipes.png)

- **New recipe**: name, reaction and batch size, or one of six examples. **Quick calculation**: materials and amounts only, no reaction
  needed. **Open a file**: a recipe saved as JSON.
- **Continue** opens the recipe you used last, at its next step.
- **The list** has a search, a filter by project and by status (*Ready to weigh*, *Weighing, 1 of 3*, …) and, under *Order*, sorting and
  grouping by project, reaction or nothing.
- **A series is one group**, with each sample's value in its own column. *Compare all* opens the samples in one table.
- **Tick recipes** to compare, archive, delete or put them in a project. The ⋯ menu of a row has the same for one recipe. Deleting asks first;
  archiving only hides.

## 4. One recipe

![Recipe](docs/screenshots/v4/recipe.png)

The header stays visible: name, sample ID, project, save state, undo and redo, **Duplicate**, **Export** (printable recipe, Excel, CSV,
JSON) and **⋯** (*Save version…* with Ctrl+S, *Version history*, *Archive*, *Delete…*). Your work is saved all the time; a *version* is a
named copy that you can return to.

| Tab | Use it to |
| --- | --- |
| **Recipe** | set the reaction, the targets and the materials |
| **Weigh** | record what you weigh, one material at a time |
| **Analysis** | read every result with the calculation behind it |
| **Series** | make a one-factor series from this recipe |

Messages (for example "Pasted 3 values") stand under the tabs. A message that asks a question, such as replacing a target, waits for
your answer.

### Recipe

At the top: reaction, batch size and targets. Below: the materials table with the total, then the **key results**. At the side: the
status, **Start weighing** and the **group balance**. In a narrow window the status stands above the table.

**Add a material.** Type a name in the last row of the table, or press *Add a material* to choose from the whole library by reactive
group, with a filter for what is in your lab. If the calculation had to assume a material value, *n materials to check before weighing*
names it and opens the input. Nothing is filled in for you.

**Batch.** *Batch size [10] [g] [in total]*: the last menu says what the mass refers to. *In total* is
everything you weigh. *Of reactive components* counts only the materials that react; solvent, catalysts and additives
come on top. Dry solids, resin (phr basis) and final dry material (after removal of reaction byproducts such as water)
are also available. The other mass is shown beside it. If you change what the mass refers to, KPA asks whether *the
recipe* or *the number* should stay. You can set both masses (**Add a target → Batch size**); if they cannot both hold,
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

Default columns: material, part (side A or B of the reaction, or the role), M, equivalent weight, f, mass, volume, wt %, mmol and meq. Below
1000 px window width M, equivalent weight and f are left out. The columns button in the table header chooses others.

**Entering amounts and targets.** Type in a cell of the table (mass, wt %, mmol, volume). The value you type
becomes an entry (white box, teal bar); calculated values are plain. The line under each mass says how it is set: *you entered*,
*fixed by you*, a target such as *1 phr on DGEBA*, or *from the ratio*. Click it to change it. Add other targets (molar ratio, share in %,
catalyst loading, phr, solids content) with **Add a target** or from the row menu (⋯).

**A share in %, for example "TREN is 20 %"**, always says of what: of the moles of the materials you tick, of their reactive groups, or of
the moles of all reacting materials. These give different amounts, so the dialog shows the mass for each before you choose. It can be
combined with a weighed amount of another material: *IPDA is 2 g and TREN is 20 % of the amines*.

**Reading the table.** You can type over a calculated value with a dotted line; tinted columns are always calculated. *meq* are the
reactive equivalents.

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

![Analysis](docs/screenshots/v4/analysis.png)

The numbers you need most are at the top. Below, each table has four columns: **result, value, calculation, type**. The *calculation* is the
arithmetic with the numbers of your recipe, so you can check it by hand. *Type* says how far to trust it (see section 5).

- **Stoichiometry**: equivalents, ratio, limiting group, excess.
- **Functionality** and **Gel point**: average functionalities, and the gel conversion from each model side by side.
- **Network**: at complete conversion, or at the conversion you type there: residual groups, sol fraction, Mc, crosslink density.
- **Groups left after reaction**, **Composition and mass balance**.
- Folded at the end: assumptions, group ledger, **Material data used**, **Equations solved**, models and settings (temperature, density).

Nothing is shown while the recipe is not solved.

## 5. Reading results

- **Assumptions and checks** stand with the results. *Check:* marks chemistry warnings (for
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

![Weigh](docs/screenshots/v4/weigh.png)

*Start weighing* (or the **Weigh** tab) shows **one material at a time**: the mass to weigh, the range within tolerance (default ±1 %), and a
field for what the balance reads. Enter saves and goes to the next material. *Whole table* shows all materials at once; the choice is kept
until you close the window. When everything is weighed and within tolerance, *Finalize record*. If something is outside, correct it or
**Review deviations…**: the list, an optional reason, then *Finalize with these deviations*. A finalized record is read-only (*Reopen for
correction* if needed).

**Bottle in your hand.** If the material has a lot or bottles in Materials, they are offered here, and one past its use-by date is marked.
Choose the one you hold, or *Other lot* and type it. Nothing is chosen for you.

**A reading that is not a mass of 0 or more** (such as `-5` or `1o.5`) is not saved, and neither is a tolerance that cannot be read or is empty. It stays in the field, marked *Not
saved*, also after a reload or a change of tab; *Keep saved …* or Esc brings back the recorded value. The record cannot be
finalized until it is corrected or discarded. The same holds for the table in *Record details*, and *Paste masses column*
takes over nothing if one line cannot be read (a blank line leaves its material unchanged).

**Lot used.** An empty lot means *not recorded*. In *Whole table*, *Same as planned* takes over the planned lot. Another lot does **not** change
the calculation: purity and equivalent weight stay those of the recipe. Lot and bottle can be corrected in *Record details* and are
printed with the record.

The actual total and the functional-group ratio from the actual amounts are shown. Each record keeps a copy of
the recipe — targets and material properties — as it was when the record was started. Editing the formulation
later does not change how old records are evaluated; the Weigh tab says when the recipe has changed since and
offers a new record. *Record details and results from the actual amounts* holds operator, date, conditions,
notes, volumes and stock concentrations, a print of the record, and the results recalculated from what was
weighed. The theoretical recipe is never changed by weighing.

## 8. Comparing formulations

![Compare](docs/screenshots/v3/after/09-compare.png)

Select two or more formulations in Recipes and click *Compare*, or *Compare all* on a series. The
comparison is one table, grouped into Sample, Materials (with the basis), Targets and Reaction outputs: rows are sample information, materials, total, functional-group ratio, targets and
selected theory outputs; columns are formulations; the first column stays visible when you scroll sideways.
Choose the basis — mass (g), wt % of total, mmol or reactive equivalents (meq); a table never mixes bases.
Materials are matched by their library entry and grade: the same material with a different molar mass,
equivalent weight, purity or groups gets its own row ("grade 2"). *Only rows that differ* hides the rest;
*CSV* / *Excel* export the table.

## 9. Materials

![Materials](docs/screenshots/v4/materials.png)

193 materials come with the program. Search by name, abbreviation or CAS number; filter by type, reactive group, missing data, or *In our lab*.
Select one to see its values, and for each **where it is from**: *Lot measured* (certificate), *Datasheet*, *Published*,
*Calculated*, *Typical value* or *Entered by you*. A value that is not known says *Unknown*; KPA never guesses it.

**Lots and bottles.** *Add a lot or bottle* records the lot with the values of its certificate, and each bottle with its dates and place.
An emptied bottle stays in old records but is no longer offered when weighing.

**Your own list.** *Import and export → Get an empty Excel list to fill in*, then *Import from Excel or CSV…*. A preview shows what will be added
before anything changes. An exported CSV keeps every property, lot and bottle.

**Library entry versus the copy in a recipe.** Each recipe keeps its own copy of a material's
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
formulations can be exchanged as JSON (*Export → JSON*, *Recipes → Open a file*).
