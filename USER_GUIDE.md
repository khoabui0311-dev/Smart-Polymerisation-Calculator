# PolyLab AI — User guide (1.2.0-rc.2)

A short guide for daily lab use. Equations and assumptions: [SCIENTIFIC_METHODS.md](SCIENTIFIC_METHODS.md).

## 1. Install

**Windows:** run `PolyLab-AI-Setup-<version>.exe` (installs for your user only, no administrator rights) or start
`PolyLab-AI-<version>-portable.exe` directly. If Windows shows "Windows protected your PC", choose *More info →
Run anyway* (the files are not code-signed). No internet connection, account or API key is needed.

**Browser:** open the deployed site, or run `npm install && npm run build && npm run preview`.

## 2. Two ways to start (Formulations page)

![Home](docs/screenshots/home.png)

- **Quick calculation** — for mixtures, dilutions and checking a recipe. Add materials and type the amounts
  you know; wt %, mmol and totals update as you type. No reaction is needed.
- **Design formulation** — give a name, a reaction and a batch size, then add materials. PolyLab asks for the
  one missing piece of information at a time ("Add a material for the N–H : epoxide ratio") until the status
  reads **Ready to weigh**.
- The six **Examples** open complete formulations you can modify.

## 3. The workspace

![Workspace](docs/screenshots/workspace.png)

From top to bottom: reaction, **targets** (batch size, functional-group ratio, …), the **materials table**, the
status line with the key results, then *Scientific analysis*, *Calculation details*, *Lab records* and
*Version history*, each opened on demand.

**Entering amounts and targets.** Type in a cell of the table (mass, wt %, mmol, volume). The value you type
becomes a target and is shown in blue; calculated values are plain. A row's *Target* column shows targets such
as "30 % of NH₂ equivalents". Add other targets (molar ratio, mol % of a group, catalyst loading, phr, solids
content, stock concentration) with **+ Add target** or from the row menu (⋯).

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

**Changing the batch size.** Type a new value in the *Total* row.
- If nothing is fixed, the recipe is **scaled proportionally**: every amount you entered is multiplied by the
  same factor and all ratios stay.
- Amounts with a closed **lock** icon (click the lock next to a value) are **fixed**: they stay exactly as they
  are, and the other entered amounts are scaled so that the total matches. Use this for a catalyst weighed from
  a stock, a polymer you have a fixed amount of, or a dilution (fix the polymer, raise the total → only the
  solvent grows). Ratios that involve a fixed amount (e.g. catalyst phr) then change accordingly — the notice
  says which amounts were kept.
- If the formulation has a batch-size target (e.g. "3 g reactive"), typing a total sets that target.
- If the fixed amounts alone are larger than the new total, nothing changes and the reason is shown.
- *Fix* on a calculated row turns the current amount into a fixed one (its previous target, if any, is replaced;
  Ctrl+Z restores it).

**Project and sample ID.** Under the name. The project groups formulations in *Saved projects*.

## 4. Reading results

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

## 5. Series (screening)

**Create series** in the workspace header: choose the target to vary (e.g. the ratio or a crosslinker share),
the values, and what stays fixed. *Generate* shows a comparison table; *Save* stores the samples as linked
formulations, *Export* writes Excel/CSV.

![Series](docs/screenshots/series.png)

## 6. In the lab

- **Export** (header): printable recipe, Excel, CSV, JSON.
- **Weigh** (header): a weighing sheet — material, target, the actual amount you type, deviation (g and %), a
  tolerance (default ±1 %), progress "n of N weighed", and the actual functional-group ratio when everything is
  weighed. Enter moves to the next material. It is stored as the formulation's lab record (same data as *Lab
  records*), so nothing is kept twice; *+ New record* starts a new sample.
- **Lab records**: the same actual amounts, with the full results recalculated from them. The theoretical
  recipe is kept unchanged.
- **Save version** stores a snapshot with a note; *Version history* restores it.

**Duplicate and modify.** *Duplicate* (header) copies the formulation; change it, then compare: *Saved
projects* → tick two or more → *Compare*. Rows that differ are highlighted; show amounts as g, wt % or mmol;
"Only rows that differ" hides the rest.

## 7. Chemical library

Search by name, abbreviation, CAS or type; star favourites; recently used materials appear first in *Add
material*. *New material* asks for essentials only (name, molar mass or Mn, functional groups); *More
properties* holds EW, AHEW, OH value, %NCO, density, purity, solids content, stock solution. Leave unknown
values empty — PolyLab never guesses them and tells you when one is needed. *Import / export* reads and writes
CSV (Excel-compatible, also `;`-separated with decimal commas).

## 8. Your data and backups

Everything is saved automatically on this computer (desktop app: `%APPDATA%\PolyLab AI`, shown by *File → Open
data folder*) or in this browser (browser version). Uninstalling the desktop app keeps the data; clearing
browser data deletes the browser version's data.

The header shows **Saved on this computer / in this browser**, or **Not saved** in red if storage failed (then
export a backup at once). Closing the window saves the value you were typing.

**Make a backup regularly:** *Settings → Export full backup (JSON)*. PolyLab reminds you on the overview pages
when formulations changed and no backup was made for a week (or ten formulations changed); *Remind me in a week*
snoozes it. Settings shows how much of the ≈ 5 MB local storage is used and warns above 70 %.
*Restore from backup…* replaces the current data after confirmation (a file from a newer PolyLab version is
refused, nothing is changed). Restore and *Reset* keep the previous data: *Undo restore/reset* puts them back. Single
formulations can be exchanged as JSON (*Export → JSON*, *Saved Projects → Import JSON*).
