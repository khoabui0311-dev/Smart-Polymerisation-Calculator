# UX implementation specification — PolyLab AI 1.3 (architecture v2)

Status: implementation spec, written before the redesign (baseline 1.2.0-rc.2, commit 0011e63).
Baseline screenshots: `docs/screenshots/v2/baseline/` (1366 × 768, browser build).

## 1. Current hierarchy (baseline)

```
Header nav: Formulations | Chemical Library | Saved Projects | Settings
├─ Formulations (home)   two large entry cards, six example cards, recent list
├─ Saved Projects        table of all formulations, grouping, compare (modal), import
├─ Workspace /#/f/<id>   one long page:
│   header: back · name · sample ID · project · Weigh · Duplicate · Create series · Save version · Export · ⋯
│   Reaction (all subsystems) → Targets (all) → Materials table → status → key results → assumptions
│   collapsible: Scientific analysis · Calculation details · Lab records · Version history
│   modals: Create series (large table), properties, targets; toast notices at the bottom centre
├─ Weigh /#/weigh/<id>   separate page
├─ Chemical Library      table + editor
└─ Settings (+ Methods)
```

Measured at 1366 × 768 (baseline script, browser build):

| Screen | Table | Total row | Status line | Page height |
| --- | --- | --- | --- | --- |
| Epoxy–amine (3 materials) | visible | visible | **below the fold (785 px)** | 1314 px |
| VU vitrimer (3 materials) | visible | visible | **below (828 px)** | 1357 px |
| IPN (4 materials, 2 networks) | **partly** | **below (1023 px)** | **below (1123 px)** | 1652 px |

## 2. Confirmed findings (reproduced)

| # | Finding | Reproduction |
| --- | --- | --- |
| F1 | IPN: reaction + targets fill the first viewport | total row at 1023 px (screenshot 04) |
| F2 | Excess vertical spacing | label column + 24–32 px section gaps; status below fold even for 3 materials |
| F3 | Formulations vs Saved Projects overlap | both list formulations; two places to look |
| F4 | Header with six equally weighted actions | screenshot 02 |
| F5 | Screening and comparison in modals | screenshots 03, 07 |
| F6 | Toasts cover the table bottom | toast at bottom centre over the total row |
| F7 | **Series grouping by `seriesLabel`** | a 5-member series appears as 5 groups "Series: N–H : Epoxide = 1.2 · 1 formulation" … (screenshot 06) |
| F8 | **Series member names keep the reference value** | members of a 0.8–1.2 series are all called "Epoxy–IPDA, N–H/epoxide 0.90 — S0n" |
| F9 | **Weighing: completion conflated with acceptance** | "3 of 3 weighed / All materials weighed." while two lines are 20–40 % off (screenshot 05) |
| F10 | Lab records evaluated against the *current* recipe | `ActualRecord` stores no recipe snapshot; editing the formulation re-interprets old records |

## 3. Target information architecture

```
Header nav: Workspace | Materials | Settings            (saved state at the right)
├─ Workspace landing  #/            (#/saved and #/home still resolve here)
│   search · Quick calculation · New ▾ (blank, examples)
│   Recent (one click to reopen)
│   Formulations grouped by project → series (one collapsible group per seriesId) → formulations
│   sort (updated / name / sample ID), filter archived, select → Compare / Move / Archive / Delete
├─ Formulation  #/f/<id>[/<tab>]    one document, four views of the same state
│   sticky bar: Workspace › Project › Name · sample ID · saved · undo/redo
│   tabs: Recipe | Analysis | Weigh | Series        primary action per view, secondary, More ⋯
│   inline message line under the tabs (no overlay)
├─ Compare  #/compare/<id>,<id>…     full-width table, first column sticky, bases, only differences, export
├─ Materials #/library               searchable table, property editor
└─ Settings #/settings (+ #/methods) backup, preferences (density), documentation, methods, about
```
`#/weigh/<id>` opens the Weigh tab. Data: no new store; formulations gain optional fields only.

## 4. Views

**Recipe** (default): compact reaction line (or subsystem bar for multi-network formulations: *All
materials | network 1 | network 2*, with a one-line summary per subsystem — mechanism, ratio, mass share,
byproduct handling), compact target list, the materials table, status line, key results, assumptions and
warnings. Primary action: **Start weighing** (enabled when solved). Secondary: Duplicate, Export ▾.
More ⋯: Save version, Versions…, Print, Archive, Delete.

**Analysis**: key outputs; per-reaction sections (functional-group balance, network/polymer predictions,
assumptions) with category markers; composition; gel-point chart; calculation traceability (properties,
ledger, equations, models) in expandable sections.

**Weigh**: large inputs; target · actual · deviation (abs, %) · tolerance status; progress shows *weighed n / N*
and *within tolerance m / n* separately; actual total and actual ratios; **Finalize record** opens a review when
something is out of tolerance or missing (intentional deviations can be recorded with a note). A record stores a
snapshot of the recipe (revision, chemicals, constraints) when it is created and is evaluated against that
snapshot; if the formulation changed later, the record says so. Previous records listed below.

**Series**: full-width panel (was a modal): variable, values, fixed targets, generated table with output
columns, chart on request, save and export. A formulation that belongs to a saved series shows the series
members (variable, value, status, open, compare all). Saving creates a new stable `seriesId`; existing
formulations are never overwritten.

**Compare**: rows = meta, materials (aligned by library id + characterising properties: M/Mn, EW, purity, so
two grades are separate rows), targets (text per formulation — different bases are not compared numerically),
reaction ratios, selected theory outputs; columns = formulations; basis g / wt % / mmol / meq; only differences;
CSV/Excel export.

## 5. Series identity and naming (defect fix)

- Members get `seriesId` (stable, shared), `seriesName`, `seriesVariable`, `seriesValue`, `seriesIndex`.
  Grouping uses `seriesId`; `seriesLabel` is kept for compatibility.
- Member name: if the reference name contains the current value of the varied target (e.g. "0.90"), that text
  is replaced by the member's value in the same format ("1.20"); otherwise `<name> — S0n`. The variable and
  value are always shown separately from the name.
- Migration on load: formulations with `seriesId` but no `seriesVariable` get variable/value parsed from
  `seriesLabel`; formulations with a `seriesLabel` but no `seriesId` get one derived from parent + variable.

## 6. Design system

Tokens (CSS variables in `src/index.css`): primary `#0F766E`, ink `#142B30`, surface `#F5F7FA`, border
`#DCE3EA`, canvas `#FFFFFF`; semantic success/warning/error (Tailwind emerald/amber/red 700 on 50).
Type: system sans; body 14 px, controls 13–14 px, section headings 16 px, page titles 22 px; tabular numbers in
tables. Spacing 4/8/12/16/24. Table rows 36 px compact (default) / 44 px comfortable (Settings → Display).
Components: `.btn`, `.btn-primary`, `.btn-ghost`, `.field`, `.tab`, `.chip`, `.msg-*`, `.th`, `.td`,
sticky headers. Lucide icons with text labels for scientific actions; icon-only buttons have tooltips and
aria-labels. No gradients, no decorative cards, no dark mode.

## 7. Measurable targets (checked by walkthrough scripts — not human studies)

| Task | Target |
| --- | --- |
| Reopen the most recent formulation | 1 click from the landing page |
| Quick calculation | 1 click to the workspace |
| Change batch size / reaction ratio | edit one cell / field in place |
| Duplicate | 1 action |
| Recipe → Weigh, → Analysis | 1 click each |
| Screening series | without leaving the formulation |
| Compare samples | one table |
| 3-material formulation at 1366 × 768, 100 % | targets, 3 rows, total and status visible without scrolling |
| IPN at 1366 × 768 | selected subsystem's materials and the total visible without scrolling |
| No horizontal page scroll | 683 px (1024 @150 %), 910 px (1366 @150 %), 1092 px (1366 @125 %) |

## 8. Results after implementation (1.3.0-rc.1)

Measured by scripts in a headless Chromium (Playwright) and in the packaged Electron app under a virtual
display; screenshots in `docs/screenshots/v2/after/`. **These are automated walkthroughs, not usability studies
with researchers.**

### Baseline → after (same examples, 1366 × 768, 100 %)

| Check | 1.2.0-rc.2 (baseline) | 1.3.0-rc.1 |
| --- | --- | --- |
| Epoxy–amine (3 materials): status line | below the fold (top at 785 px), page 1314 px | visible; page 768 px (no scroll) |
| IPN (5 materials, 2 networks): total / status | total at 1023 px, status at 1123 px, page 1652 px | both visible; page ≈ 875 px |
| Table row height | 48 px (two-line material cell) | 35 px (compact), 41 px comfortable |
| One saved series of 5 samples | 5 group headers ("Series: N–H : Epoxide = 0.8 · 1 formulation" …) | 1 group "… 0.80–1.20 · Series · 5 samples · N–H : Epoxide 0.8–1.2" |
| Member names | all "… N–H/epoxide 0.90 — S0n" | "… 0.80 — S01" … "… 1.20 — S05" |
| Weighing with 2 of 3 outside ±1 % | "3 of 3 weighed", "All materials weighed." | "3 of 3 weighed" and "1 of 3 within ±1 %", warning naming the materials, review before finalizing |
| Navigation destinations | 4 (Formulations, Saved Projects, Chemical Library, Settings) | 3 (Workspace, Materials, Settings) |
| Header actions in the formulation | 6 equal buttons (Weigh, Duplicate, Create series, Save version, Export, ⋯) | 1 primary (Start weighing) + Duplicate + Export + ⋯ More |
| Series / Compare | modal dialogs | full-width tab / page |
| Notices | floating toast at the bottom (could cover the table) | inline line under the tabs |

### Interaction counts (walkthroughs.e2e.mjs, step "interaction counts")

| Task | Actions | How |
| --- | --- | --- |
| Reopen the most recent formulation | 1 | Workspace → card under *Continue* |
| Start a quick calculation | 1 | Workspace → *Quick calculation* |
| Change batch size | 1 cell | type in the *Total* cell |
| Change reaction ratio | 1 field | type in the ratio target |
| Duplicate | 1 | header *Duplicate* |
| Recipe → Weigh | 1 | *Start weighing* or the Weigh tab |
| Analysis | 1 | Analysis tab |
| Screening series | 1 (tab), URL stays on the formulation | Series tab |
| Compare the samples of a series | 1 | series group → *Compare all* (one table) |

### Initial viewport (workflow.e2e.mjs, desktop.e2e.mjs)

| Window | Epoxy (3 materials) | IPN (5 materials, *All materials*) |
| --- | --- | --- |
| Browser 1366 × 768 | targets, rows, total, status visible | visible |
| Browser 1440 × 900, 1920 × 1080 | visible | visible |
| Desktop app, 1366 × 768 screen, 100 % | visible | — |
| Desktop app, 125 % | visible | — |
| Desktop app, 150 % | targets and rows visible; total and status need a short scroll | — |
| Windows CI, 1024 × 768 screen: 100 % / 125 % / 150 % | all visible / total and status below / only targets visible | — |

No horizontal page scroll at 683, 910, 1092, 1366, 1440 and 1920 px. Accessibility: axe-core (WCAG 2 A/AA rules)
0 violations in 12 views of workflow.e2e.mjs and 4 of walkthroughs.e2e.mjs.
