# PolyLab AI — Human-Centered Product Design v3 (1.4.0-rc.1)

> Scientific precision. Human experience.

This document records the design audit of 1.3.0-rc.1, the findings, the visual direction,
the screen specifications and the design system for 1.4.0-rc.1. Results of the implementation are in §9.

**About the personas.** The five personas below are *simulated* walkthroughs carried out by the
developer against the running application and the 1.3 screenshots (`docs/screenshots/v3/baseline`).
They are a structured heuristic review, **not user research**. No real users were observed. Every
claim of the form "a persona would…" is a hypothesis to be checked with real researchers.

---

## 1. Audit method

1. Open each screen of 1.3.0-rc.1 at 1366×768 (Workspace landing, Recipe for a simple epoxy and an
   IPN, Analysis, Weigh, Series, Compare, Materials, Settings).
2. For each persona: state the intent, walk the most frequent task, and note where the persona has
   to understand *how the program works* instead of *doing chemistry*.
3. Rate cognitive workload qualitatively (low / medium / high) from: number of concepts that must be
   held in mind, number of controls to scan before the next action, and vocabulary that is not the
   persona's own.

## 2. Personas (simulated)

| Persona | Intent | Most frequent actions | Likely confusion in 1.3 | Workload |
| --- | --- | --- | --- | --- |
| **P1 — First-year PhD student** | "My supervisor said 10 g of epoxy at stoichiometric ratio. How much amine?" | create from an example, change batch and ratio, weigh | "Targets", "Reactive mass", "Retained dry mass", "N–H : Epoxide ratio" are solver vocabulary; empty table gives no sense of *what to type first*; blue/white/amber cell legend is small and abstract; "Ready to weigh." sounds like experimental approval | high |
| **P2 — Experienced polymer scientist** | design a network: balance groups, check gel point, compare off-stoichiometry | edit ratio, read Analysis, run a series | Analysis is a long list of tables; the *interpretation* (which group limits, how far from balance, does it gel) must be assembled from the ledger, key outputs and the prediction list | medium |
| **P3 — Lab technician** | weigh what the recipe says, record deviations | open Weigh, type actual masses, finalize | the current material is not highlighted; numbers are large but deviation columns compete with the input; tolerance and completion are separate (good) | medium |
| **P4 — Industrial R&D engineer** | scale a validated recipe, check solids and composition, export | change batch size, read wt%, export, compare grades | which basis does each composition value use? precursor vs retained dry mass for IPN/VU; Compare is dense with many equal rows | medium |
| **P5 — Returning multi-project user** | continue yesterday's sample, find a project | open landing, find formulation | "Continue" duplicates the first rows of the list below; all projects collapsed into one long table; the landing reads like a database admin page | medium |

## 3. Findings — where the user must understand the implementation

| # | Finding | Persona | Severity |
| --- | --- | --- | --- |
| F1 | Landing: "Continue" (6 cards) repeats the top rows of the table directly below; no sense of *my* workspace; projects only as group rows inside a table | P5, P1 | high |
| F2 | Batch target labelled by basis name ("Reactive mass", "Retained dry mass") — the question the user has is "how much do I want to prepare?" | P1, P4 | high |
| F3 | Cell states (entered / calculated / fixed / missing / conflict) rely on pale fills that are hard to tell apart; *fixed* amounts are only a lock in the legend | P1, P2 | high |
| F4 | Solved state says "Ready to weigh." with no statement of what was satisfied or what to do next, and can be read as experimental approval | P1 | high |
| F5 | Incomplete state lists missing materials but not *why* the quantity matters | P1 | medium |
| F6 | Ratio targets need typing; exploring 0.8–1.2 is many keystrokes, no sense of the range | P2 | low |
| F7 | Analysis: no interpretation header — functional-group balance, limiting group, excess and ideal gel conversion are spread over 3 sections | P2 | high |
| F8 | Composition values show no basis next to them; precursor vs reactive vs retained dry mass is a list of rows, not a flow | P4 | high |
| F9 | Weigh: no "next material" focus; progress bar uses the primary colour also used for buttons | P3 | medium |
| F10 | Series: configuration and results in one long column; results table header scrolls away | P2 | medium |
| F11 | Visual: white everywhere, borders on every element, teal used for both actions and data — the "admin dashboard" impression | all | medium |
| F12 | No personal context: no display name, no "your materials", recently used materials only inside the add-material dropdown | P5 | low |

## 4. Proposed solutions (summary)

| Finding | Solution |
| --- | --- |
| F1, F12 | Personal landing: greeting (optional display name), three primary actions (continue last / new formulation / quick calculation), "Continue" limited to 4 items that show the *next step* (the list keeps them, so projects and series stay complete), collapsible **project sidebar** (All, each project, No project, Archived), "Your materials" (most used + favourites → start a quick calculation with that material), "Start from a template" |
| F2 | Natural-language target labels: *"How much to prepare"* with a basis selector worded as "of the whole batch / of the reactive components / of dry solids / of retained dry material"; ratio targets keep the expert name (e.g. "N–H : Epoxide") with a plain sub-label "equivalent ratio" |
| F3 | Distinct cell grammar: **entered** = white input with a teal left rule and dark text; **calculated** = no box, sage-tinted text-weight normal; **fixed** = warm accent (#D9AD70) left rule + lock icon; **missing** = amber dashed outline with "needs a value"; **conflict** = red outline + text. Legend becomes a one-line key next to the table total |
| F4, F5 | Status explains *what*, *why*, *next*: solved → "All targets are satisfied" + list of satisfied targets + next actions (Start weighing / Analysis / Series) + "A solved calculation is arithmetic; it does not indicate experimental success or chemical safety." Incomplete → names the missing quantity, why it is needed, and one action button |
| F6 | Optional slider beside each ratio target (0.5–1.5 window around the value), numeric field stays primary; the slider commits on release as one undo step and never changes the target type |
| F7 | Analysis "Interpretation" header per reaction: balance bars (A vs B equivalents), ratio, limiting group and excess %, ideal gel conversion (Flory–Stockmayer) labelled *ideal theory* |
| F8 | Composition bars (one per material, one hue, values labelled) with their basis; mass flow "precursors → reactive → retained dry (− byproduct removed)" with numbers and basis on every value |
| F9 | Weigh: the next unweighed material is highlighted with a "Next" marker and a larger target, and receives focus; progress uses sage |
| F10 | Series: configuration and a separate *Results* block (heading, sticky header and first column, "Only columns that change") |
| F11 | New palette and surfaces (§5): canvas #F6F7F9 background, white work surfaces, fewer borders, hierarchy by type and spacing |

Not done (out of scope or rejected): chatbot/AI explanations (brief forbids paid APIs; guidance is
deterministic from solver diagnostics and reaction metadata), DOE, morphology predictions.

## 5. Visual direction

| Token | Value | Use |
| --- | --- | --- |
| Primary (forest teal) | `#174E46` | primary buttons, selected tab, focus ring, links |
| Primary hover | `#123D37` | |
| Sage | `#84B5A7` | progress, quiet data accents, calculated-value rule, sidebar selection tint |
| Canvas | `#F6F7F9` | page background |
| Surface | `#FFFFFF` | work surfaces (tables, panels, dialogs) |
| Warm accent | `#D9AD70` | *fixed* quantities (lock), favourites |
| Ink | `#142B30` | headings |
| Border | `#E3E7EC` | single hairline, only where grouping needs it |
| Success | emerald-700 `#047857` on emerald-50 | |
| Warning | amber-800 `#92400E` on amber-50 | |
| Error | red-700 `#B91C1C` on red-50 | |

All text/background pairs used meet WCAG AA (4.5:1 for body text; checked by axe in the e2e suite).
Warm accent and sage are never used as text colours on white (contrast too low); they are rules,
fills and icons only, always paired with a text label.

**Typography.** Inter/system UI, 14 px body, 22 px page title, 15 px section title, tabular numerals in
tables. Hierarchy by weight and space, not boxes.

**Motion.** 120–180 ms colour/opacity transitions for hover/focus; a 700 ms sage background fade on
a calculated cell whose value changed (communicates *the recalculation touched this*). All motion is
disabled under `prefers-reduced-motion: reduce`.

## 6. Screen specifications

### 6.1 Workspace landing
- Header: "Good morning, *name*" (or "Workspace"), a one-line summary ("3 projects · 12 formulations").
- Primary actions row: **New formulation** (primary), Quick calculation, Import.
- Left: project sidebar (collapsible, state persisted): All formulations, projects with counts, No project, Archived.
- Main: *Continue* (max 4 cards with the next step, only on "All"), then the list for the selected project (series grouped), search.
- Right/below: *Your materials* (favourites + most used, each starts a quick calculation with that material) and *Start from a template*.
- Empty DB: getting-started with the same three entry points, examples.

### 6.2 Formulation — Recipe
- Header unchanged (1.3 structure is efficient); canvas background, white work surface.
- Targets row: "How much to prepare" [value][unit] "of" [basis]; ratio: [expert label] [value] [slider].
- Table: cell grammar of F3; change flash on recalculated cells.
- Status below the total: tone icon, title, *why*, actions; solved → satisfied targets, next actions, disclaimer.

### 6.3 Analysis
- Interpretation header per reaction (balance bars, ratio, limiting group, excess, ideal gel conversion).
- Composition bars with basis (one hue, labelled — no categorical palette needed); mass flow weighed → retained dry.
- Existing tables (ledger, composition, predictions) follow, with traceability collapsed.

### 6.4 IPN
- Subsystem chips unchanged; summary table gains the basis label in each header; composition strip shows each network's share of retained dry mass, with the disclaimer that composition does not establish morphology.

### 6.5 Weigh / Series / Compare
- Weigh: next-material focus (marker, larger target, input focused), sage progress.
- Series: configuration and results side by side on wide screens, sticky header, "Only columns that change".
- Compare: rows grouped (sample / materials with basis / targets / reaction outputs), differing rows tinted, "Only rows that differ" on demand.

## 7. Design system (components)

| Component | Rule |
| --- | --- |
| Button | `.btn-primary` (one per view), `.btn` (secondary), `.btn-ghost` (tertiary), `.btn-danger`; 32 px high; focus ring 2 px primary |
| Input | `.field`; hover border darkens; focus ring 2 px primary/20 |
| Table | white surface, header 12 px slate-600, row hairlines slate-100, numbers right-aligned tabular |
| Tabs | underline 2 px primary on selected |
| Chips | radio/toggle groups; selected = primary tint |
| Dialog | `Modal`, Esc closes, focus trapped |
| Menu | `Popover` + `MenuItem`, arrow keys, Esc |
| Messages | `.msg-info/ok/warn/error` inline, never overlay |
| Empty state | `EmptyState`: icon, what is empty, why it matters, one action |
| Tooltips | native `title` for secondary explanations; never the only place for essential information |

## 8. Guardrails kept

- Targets are never removed or reinterpreted silently (1.2 confirm-replace flow kept).
- Solved ≠ success: explicit disclaimer in the solved state and the Analysis header.
- Precursor vs retained dry composition always labelled with its basis.
- Calculated composition never presented as morphology evidence.
- Records keep their recipe snapshot; weighing never changes the theoretical recipe.

## 9. Results

What was implemented for each finding, and how it was checked. "Automated" means a script in a real browser
(Playwright + Chromium) or the desktop app; it is **not** evidence that people find the design easier.

| Finding | Implemented | Automated check | Human validation |
| --- | --- | --- | --- |
| F1 landing | greeting, entry points, Continue (4, next step), Your materials, templates, project sidebar (collapsible, persisted), Archived entry | `e2e:human` P5, `e2e` landing steps, axe | not done |
| F2 batch wording | "Prepare [v] [unit] [in total / of reactive components / of dry solids / of resin / of final dry material]"; IPN share in plain words | `e2e:human` P1, P4 | not done |
| F3 cell grammar | entered / fixed / calculated / needs a value / conflict, legend, change flash | `e2e:human` P2 (styles, flash), axe (contrast) | not done |
| F4 solved state | satisfied targets, next steps, disclaimer; title unchanged | `e2e:human` P1, `e2e` (all "Ready to weigh." steps) | not done |
| F5 incomplete/error | *Why:* line for empty, underdetermined, no scale, contradictory | `e2e:human` P1; `e2e` conflict/missing steps | not done |
| F6 ratio exploration | optional slider, one undo step, numeric entry kept | `e2e:human` P2 | not done |
| F7 Analysis | Interpretation section (balance, limiting, excess, ideal gel conversion, composition, mass flow) | `e2e:human` P2, P4; `e2e` Analysis step | not done |
| F8 bases | basis on composition bars, mass flow, IPN summary headers | `e2e:human` P4 | not done |
| F9 Weigh | Next marker, focus, larger target, sage progress | `e2e:human` P3, `e2e` Weigh steps | not done |
| F10 Series | Results heading, sticky header and first column, only changing columns | `e2e:human` series step | not done |
| F11 visual | palette, canvas + surfaces, fewer borders, reduced motion | axe 0 violations (20 views), reduced-motion step, screenshots | not done |
| F12 personal | name, mass unit, default columns in Settings → Personal; Your materials | `e2e:human` P1, P5 | not done |

Screenshots: `docs/screenshots/v3/baseline/` (1.3) and `docs/screenshots/v3/after/` (1.4; same scenario script,
1366 × 768, plus four persona screenshots). Test results: VALIDATION_REPORT.md §00.

**Trade-offs found during validation.** The richer solved status (satisfied targets, next steps, disclaimer)
is taller than the 1.3 one-liner. To keep the IPN example's status in the first 1366 × 768 viewport, the
solved state shows a count instead of the list when there are more than two targets, and the network summary
was compacted. In the desktop app at 125 % scaling the status box is now partly below the fold (fully visible
in 1.3).
