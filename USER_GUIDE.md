# PolyLab AI — User guide (1.2.0-rc.1)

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

**Spreadsheet keys.** Enter / ↑ ↓ move between rows · Tab moves to the next field · Shift+↑↓ selects rows and Ctrl+C
copies them (tab-separated, paste into Excel) · Alt+↑↓ reorders · Ctrl+Z / Ctrl+Y undo/redo.
Paste from Excel: a block of names and amounts into *Add material* creates rows; a column of numbers pasted
into a mass/wt %/mmol cell fills the rows below.

**Changing a material.** Row menu ⋯ → *Replace with another material…* keeps the row's amount or target and
swaps the chemical (e.g. MXDA → another diamine). *Properties, stock solution…* edits the copy used in this formulation (the library entry is unchanged).

**Changing the batch size.** Type a new value in the *Total* row: every amount scales and all ratios stay.

## 4. Reading results

- **Assumptions / Check line** under the results: always visible. *Check:* marks chemistry warnings (for
  example acrylates homopolymerise in thiol–ene, a multifunctional monomer in ROP). *Assumptions* lists
  unspecified purities and inferred molar masses — click *Review* to see and edit them.
- Labels in the analysis: **model** = idealised theory under stated assumptions; **empirical** = uses your
  empirical parameters; **needs experiment** = cannot be predicted from the formulation. Unmarked values are
  exact arithmetic.
- A gel point is not vitrification and not full cure. Epoxy–anhydride gives stoichiometry only.

## 5. Series (screening)

**Create series** in the workspace header: choose the target to vary (e.g. the ratio or a crosslinker share),
the values, and what stays fixed. *Generate* shows a comparison table; *Save* stores the samples as linked
formulations, *Export* writes Excel/CSV.

![Series](docs/screenshots/series.png)

## 6. In the lab

- **Export** (header): printable recipe, Excel, CSV, JSON.
- **Lab records**: enter what was actually weighed; deviations and the actual ratio are recalculated. The
  theoretical recipe is kept unchanged.
- **Save version** stores a snapshot with a note; *Version history* restores it.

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

**Make a backup regularly:** *Settings → Export full backup (JSON)*. *Restore from backup…* replaces the
current data after confirmation (a file from a newer PolyLab version is refused, nothing is changed). Single
formulations can be exchanged as JSON (*Export → JSON*, *Saved Projects → Import JSON*).
