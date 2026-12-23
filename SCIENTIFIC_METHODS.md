# Scientific Methods

This document lists every calculation PolyLab AI performs, with variables, units, assumptions, the domain of
validity and references. The implementation is in `src/engine/`; the reference cases that check it are in
`tests/` and are described in [VALIDATION_REPORT.md](VALIDATION_REPORT.md).

## 0. Result classification

| Kind | Meaning | Examples |
| --- | --- | --- |
| **Exact** | Arithmetic on entered quantities and stated properties; no physical model. | masses, moles, equivalents, wt %, eq ratio r, f_n, f_w, nominal crosslinker concentration |
| **Theoretical** | Prediction of an idealised model; valid only under its stated assumptions. | Carothers X̄n, Flory–Stockmayer gel point, Macosko–Miller M̄w and sol fraction, ν, M_c, G |
| **Empirical** | Depends on user-supplied empirical parameters. | Mayo–Lewis copolymer composition (r₁, r₂), anything needing k_d, f |
| **Needs experiment** | Not predictable from the formulation. | vitrification, Tg, actual conversion, dispersity, relaxation time of vitrimers |

Unknown properties are never replaced by defaults, except that an unspecified purity is treated as 100 % and
this assumption is reported on every affected line.

## 1. Units

Mass mg/g/kg, volume µL/mL/L, amount mmol/mol, equivalents meq/eq. Internally: g, mL, mol, eq. Displayed
numbers are rounded only for display; calculations use IEEE double precision.

## 2. Material decomposition of a dispensed amount

For a line with dispensed mass `m` (the solver's unknown):

| Quantity | Expression |
| --- | --- |
| material mass (solute of a stock solution) | `m_mat = m · x_mat`, with `x_mat = c_wt/100` for a wt % stock, `c_{g/L}/(1000 ρ_sol)` for g/L, `c_{mol/L} M/(1000 ρ_sol)` for mol/L, 1 otherwise |
| carrier/solvent of the material | `m_mat · (1 − s)`, `s` = solids content (dispersions, resin solutions) |
| active (reactive) mass | `m_act = m_mat · s · P`, `P` = purity (fraction) |
| moles | `n = m_act / M` |
| equivalents of group g in reaction R | `eq = n · f_{g,R}` or `m_act / EW_active` or `m_mat / EW_as-supplied` |

**Equivalent weights.** An EW quoted *as supplied* (EEW, AHEW, OH value, %NCO of a commercial grade) already
includes purity and inert content, so it is applied to the material mass **without** a second purity
correction. An EW on the *active* basis is applied to the active mass. A measured EW overrides the nominal
group count. When M is unknown but an EW and a count are known, `M = count · EW` is inferred and labelled.

**Industrial conversions** (exact): `EW = 56100 / (OH value | acid value | amine value)` [g/eq, mg KOH/g];
`EW = 4202 / %NCO`; `EW = 1000 / (mmol/g)`.

**Degree of functionalization** scales the nominal group count of end-functionalised oligomers/polymers.

## 3. Reaction-dependent functionality

Each reaction model defines, per side, which groups react and **how many reactive sites each group
contributes in that reaction**:

- primary amine: 2 sites (N–H) with epoxides, acrylates (aza-Michael, both N–H), isocyanates take 1 per amine group for initial urea formation (biuret chemistry excluded);
  1 site with acetoacetates (primary-selective vinylogous urethane model), aldehydes (imine) and cyclic carbonates; the optional mixed-amine NIPU model counts one site per NH₂ or NH group.
- secondary amine: 1 site where N–H addition applies; tertiary amine: **0** (catalyst only);
- anhydride: 2 sites toward epoxide/alcohol (one ring-opening gives one ester + one acid);
- alkyne: 2 thiols per alkyne in radical thiol–yne.

Example: TREN (3 NH₂ + 1 tertiary N) has f = 6 in epoxy–amine and f = 3 in vinylogous urethane chemistry.

## 4. Constraint solver

Unknowns: the dispensed mass `x_j` of every line (g). Every supported quantity of every selection is linear in
`x`: `Q(S) = Σ_j a_j(S, q) x_j` with per-gram coefficients from §2.

- **Value constraint**: `Σ_j a_j x_j = V`.
- **Ratio constraint**: `Σ num − k · Σ den = 0`, with `k = value × scale` (ratio 1, percent and phr 0.01,
  per-litre 10⁻³). Molar ratios a : b, mol % substitutions, eq %, catalyst loading per functional group,
  wt %/vol % of a basis, phr and concentrations are all ratio constraints.

For phr involving reactive components, the base resin/rubber lines must be explicitly confirmed; a hardener is not automatically part of the denominator. The numerator must be outside the reference and the reference mass positive. Polymer-only rubber recipes retain their polymer-role default.

Bases: total, reactive components, dry solids (non-volatile), resin/rubber (for phr; user-selectable lines),
solvent/volatile, retained final mass (matrix precursor mass + designated retained liquid − removed condensation byproduct at a stated extent). The basis
is always shown; the solver never switches basis silently.

Solution: incremental Gaussian elimination with partial pivoting, tracking which original constraints
combine into each eliminated row (tolerance `1e-10` on pivots, `1e-8·(1 + max|b|)` on right-hand sides):

| Outcome | Report |
| --- | --- |
| independent rows = unknowns, all x ≥ 0 | **solved** |
| row reduces to 0 = 0 | **redundant** (consistent; warning, lists the constraints involved) |
| row reduces to 0 = c ≠ 0 | **contradictory** (lists the constraints that conflict) |
| rank < unknowns | **underdetermined** (lists the lines whose amounts are not fixed) |
| all equations homogeneous | **no scale** (add a batch size or a fixed amount) |
| some x < 0 | **physically impossible** (names the negative component) |
| property needed but unknown | **invalid** (names the missing property) |

**Zero-forced amounts.** If a row `Σ a_j x_j = 0` has coefficients of one sign on all lines not already known to be
zero, nonnegative masses make each of those lines exactly 0 (e.g. a fixed 0 g, a ratio of 0, or a chain of these).
Such lines are eliminated first, so elimination roundoff (~1e-16 of the batch) is not mistaken for a conflict.
This happens before a recipe is called contradictory. The result is used only if every original row still satisfies `|residual| ≤ 1e-8 · (|b| + Σ|a_j x_j|)`.

## 5. Mass balance and byproducts

`Σ m_lines = Σ matrix_precursor + Σ removed_solvent + Σ designated_retained_liquid` is checked for every solution. Condensation byproducts (water from
polyesterification / VU / imine formation, etc.) are computed as `n_byproduct = bonds × ν_bp`.
The byproduct fate is shown in the reaction settings (default removed); a retained-mass constraint requires a stated removal extent. Explicit liquid retention/removal is a recipe-level mass-balance assumption, not a swelling/evaporation model.

## 6. Step-growth stoichiometry (exact)

`eq_A = Σ eq_{A,i}`, `eq_B = Σ eq_{B,i}`. The stoichiometric ratio is quoted in each model's convention (e.g.
N–H : epoxide, NCO : OH, SH : C=C, NH₂ : AcAc). `r = min(eq_A, eq_B)/max(eq_A, eq_B) ≤ 1`.

Functionalities of each side (per molecule of species carrying that side's groups):

- number average `f_n = Σ n_i f_i / Σ n_i`
- group (weight) average `f_w = Σ n_i f_i² / Σ n_i f_i`
- branching factor `B = f_w − 1 = Σ n_i f_i (f_i − 1) / Σ n_i f_i`

Nominal crosslink-junction concentration: moles of molecules with f ≥ 3 per gram of reacting mass. This is a
**formulation** quantity and is never reported as an effective crosslink density.

## 7. Linear step growth

**Carothers** (difunctional only; monofunctional species excluded):
`X̄n = (1 + r) / (1 + r − 2 r p)`, p = conversion of the limiting group. r = 1, p = 0.99 → X̄n = 100.

**Molecule counting** (any composition, pre-gel): `X̄n = N₀ / (N₀ − b)`, `M̄n = (m₀ − m_bp,removed) / (N₀ − b)`,
b = number of bonds formed. Monofunctional chain stoppers enter N₀ naturally (equivalent to Odian's
`r = N_A / (N_B + 2 N_B′)`).

## 8. Network formation (Flory–Stockmayer, Macosko–Miller)

Assumptions: ideal step growth, equal and independent reactivity of all groups of a type, no intramolecular
reactions (loops) in finite species, no side reactions, A reacts only with B.

**Gel point**: `p_A,c · p_B,c · B_A · B_B = 1` with `p_B = r p_A` when A is limiting, so
`p_lim,c = 1 / √(r · B_lim · B_ex)`. If `p_lim,c > 1` the system **cannot gel**, even at full conversion.
Stoichiometric A2 + B3: `p_c = 1/√2 = 0.7071`. Carothers/Pinner (`p_c = 2/f_av`, `f_av = 2 eq_lim / N`) is shown
for comparison; it gives a higher p_c than Flory–Stockmayer because it is a number-average criterion (a
statement about the two theories, not about experiment).

**Macosko–Miller (recursive)** — pre-gel weight-average molar mass (A–B and A–A); post-gel: the probability
`P` that a bond looking out from a site leads to a finite chain solves `P_A = 1 − p_A + p_A Σ_j w_{B,j} P_B^{f_j−1}`
(and symmetrically). Solve the nontrivial survival root q = 1 − P by a bracketed scalar root after dividing out q = 0, using stable log1p/expm1. For a branching criterion within 1e-8 above unity, or a functionality distribution outside the monotone bracket model (1 < f < 2), withhold finite post-gel values rather than silently publishing an uncertain root. From P: sol fraction `w_s`, elastically active
junctions (`X_m`, m ≥ 3 infinite arms, binomial in `1 − P`), elastically active strands `ν = ½ Σ m X_m`, cycle
rank `ξ = ν − μ`, `M_c,app = 1000/ν_e` for ν_e in mmol/g: reacting mass after theoretical byproduct loss, including sol, per active strand. It is not a measured gel-only strand molar mass. A–A homo-condensation (silanols):
`α_c = 1/(f_w − 1)`. Cyclotrimerization: `α_c = 1/(2(f_w − 1))` for the group conversion.

**How to read the ideal gel point.** Observed gel points may deviate from the ideal prediction — earlier or later — because of cyclization, unequal or substitution-dependent reactivity, reaction selectivity and side reactions, phase separation, vitrification and other non-ideal effects. The ideal value is a reference point, not a bound. The Analysis and Theory views show both conversions of the A/B site populations; a change of conversion basis preserves the valid evaluated reaction state. (Cyclization alone tends to delay gelation, but unequal reactivity, selectivity or phase separation can shift it in either direction, so no general direction is claimed.)

**Gel ≠ vitrification ≠ full cure.** Vitrification depends on Tg(conversion) and cure temperature and is
always labelled "needs experiment". Conversion-dependent values are only shown at a conversion the user
states, or as the *theoretical limit at complete conversion of the limiting group* (labelled as such).

## 9. Rubber elasticity (optional)

Only when the user supplies network density ρ and temperature T: `G_affine = ν ρ R T`,
`G_phantom = ξ ρ R T`, `E ≈ 3G` (incompressible). Not valid for glassy, filled, semi-crystalline,
liquid-crystalline elastomers, swollen or dynamic networks, nor below the rubbery plateau.

## 10. Chain growth

**Radical (meth)acrylate/vinyl**: only nominal quantities (C=C concentration, crosslinker C=C fraction,
initiator ratio). Mn, gel point and crosslink density of free-radical networks are **not** predicted (strongly
kinetics-dependent, early microgelation). Thiol–ene with homopolymerisable acrylates triggers a mixed-mode
warning: network and staged group-consumption predictions are withheld when the mixed-mode radical mechanism is unresolved; initial feed stoichiometry remains available.

**Mayo–Lewis terminal model** (empirical, user r₁ r₂): `F₁ = (r₁ f₁² + f₁ f₂)/(r₁ f₁² + 2 f₁ f₂ + r₂ f₂²)`.
Composition drift by Skeist integration (RK4 in `u = −ln(1 − X)`), validated against the Meyer–Lowry closed
form. Feed composition ≠ copolymer composition.

**Living / controlled** (RAFT, ATRP, NMP, ROP, ROMP): `M̄n,th = M_CTA + Σ_i p_i (n_i / n_CTA) M_i` with
per-monomer conversions `p_i`. ATRP/ROP initiators with several initiating sites divide per arm. RAFT
optional: chains from initiator `2 f n_I (1 − e^{−k_d t})`, livingness fraction. Dispersity is not predicted.

## 11. Multi-reaction systems (IPN, semi-IPN, dual cure)

Each reaction subsystem has its own model, stage number, conversion and byproduct fate. Lines are assigned to
one or more subsystems. The **functional-group ledger** tracks groups per participating material line and applies distinct stages in order: groups consumed in stage 1 reduce only the assigned populations available for stage 2 (e.g. thiol–Michael with excess acrylate, then radical cure of
the remaining acrylate). Network mass ratios (e.g. 80 : 20 LCE : vitrimer) are imposed on the retained dry
mass of each subsystem. Mixing precursors does not by itself demonstrate an IPN morphology.

## 12. Formulation-level quantities

wt % of any basis, mol % of reactive components, vol % (additive volumes, densities required), phr (resin /
rubber basis chosen by the user; multiple base rubbers sum to 100), solids content, volume solids, dry density,
PVC and filler volume fraction, theoretical dry film thickness `DFT = WFT × volume solids`, volatile content
g/L (formulation arithmetic; VOC-exempt solvents flagged; not a regulatory VOC determination). Latent catalysts
(photobase/photoacid generators): precursor amount vs released species `n_rel = n_precursor × per-molecule ×
activation yield` (yield user-supplied; never assumed 100 %). No relaxation-time predictions for vitrimers.

## 13. Model registry

| Family | Model | Mechanism | Status |
| --- | --- | --- | --- |
| General | No reaction (mass-based) | none | validated |
| Step-growth | Generic / custom A–B | step | validated |
| Epoxy | Epoxy–amine | step | validated |
| Epoxy | Epoxy–anhydride (stoichiometry only, see below) | step | validated |
| Epoxy | Epoxy–acid, –thiol, –phenol, –hydroxyl | step | implemented |
| Thiol-X | Thiol–acrylate (thiol-Michael) | step | validated |
| Thiol-X | Thiol–ene (radical), thiol–yne | step | validated |
| Thiol-X | Thiol–isocyanate | step | implemented |
| Michael | Aza-Michael (amine–acrylate) | step | implemented |
| Isocyanate | Isocyanate–polyol | step | validated |
| Isocyanate | Isocyanate–amine | step | implemented |
| Condensation | Polyesterification, polyamidation | step | validated |
| Vitrimer | Vinylogous urethane | step | validated |
| Vitrimer | Imine | step | implemented |
| Click chemistry | CuAAC (organic azide + terminal alkyne) | step | implemented |
| Reversible covalent networks | Furan–maleimide Diels–Alder | step | implemented |
| Reversible covalent networks | Acylhydrazone, oxime | step | implemented |
| Reversible covalent networks | Neutral boronic ester formation | step | implemented |
| Reversible covalent networks | Activated pyridyl disulfide + thiol | step | implemented |
| Condensation | Methyl / ethyl ester transesterification with alcohol | step | implemented |
| Condensation | Acyl chloride–amine / alcohol | step | implemented |
| Isocyanate-free | Cyclic carbonate–amine (NIPU, primary-selective) | step | validated |
| Isocyanate-free | NIPU, primary + secondary amines (opt-in) | step | implemented |
| Silicone | Hydrosilylation | step | validated |
| Silicone / sol–gel | Silanol condensation (A–A) | self | validated |
| Homopolymerization | Cyclotrimerization | trimerization | implemented |
| Chain-growth | Free radical (nominal quantities only) | chain | implemented |
| Controlled radical | RAFT, ATRP | living | validated |
| Controlled radical | NMP | living | implemented |
| Ring-opening | ROP, ROMP | living | validated |
| Chain-growth | Ionic polymerization | catalog | planned (formulation arithmetic only) |
| Homopolymerization | Benzoxazine, bismaleimide | catalog | planned (formulation arithmetic only) |

*Validated* = the model's numerical outputs are checked against independent analytical reference cases in the
automated test suite. *Implemented* = same verified engine, standard equations, but no family-specific
reference case yet. *Planned* = no predictions exposed. The family-specific cases are listed in
VALIDATION_REPORT §3b.

**Epoxy–anhydride is stoichiometry only.** Each anhydride reacts with two epoxide-derived units in the
alternating, chain-wise (anionic) mechanism; the A–B step-growth statistics, which count one site per
anhydride, cannot represent this and would wrongly predict that DGEBA + anhydride never gels. PolyLab therefore
gives the exact stoichiometry (A/E ratio, phr, ester linkages, mass balance) and states that gel point, molar
mass and network structure are not predicted. Etherification (epoxide homopolymerisation) under the
accelerator is not modelled either.

**ROMP / ROP molar mass.** M̄n = M(initiator or control agent) + DP·M(monomer) counts the whole initiator
molecule as end group. For ROMP the real end groups are the alkylidene fragment and the quench agent, so M̄n is
off by their mass difference (negligible for DP ≫ 1). Đ is never predicted.

## 14. Known limitations

- M̄w is computed by Macosko–Miller for A–B and A–A systems; it is not computed for systems containing AB-type
  molecules (both groups on one molecule) — FS/MM are skipped for those and reported as such.
- A non-integer average functionality (e.g. a polydisperse oligomer with a measured EW) is treated as one
  species with that functionality; the real functionality distribution is unknown.
- Volume calculations assume additive volumes.
- The group ledger now tracks each original material line's inventory. It remains an idealized staged estimate, not a general species-resolved dual-cure solver. Simultaneous overlapping stages, unresolved multisite transformations, and reuse of newly generated groups are withheld; intact NH₂ counts cannot be inferred from aggregate partial N–H conversion. Residual highlights and network predictions of each subsystem use its initial feed independently; do not sum overlapping site populations. Invalid conversion states withhold the ledger rather than silently using complete conversion.
- No cyclization, unequal reactivity (e.g. primary vs secondary amine N–H) or substitution effects. Measured gel
  points, sol fractions and crosslink densities can therefore differ from the ideal values in either direction.
- No kinetics, Tg (Fox, Gordon–Taylor, DiBenedetto), Flory–Huggins or Flory–Rehner swelling models yet.

## 15. References

1. Odian, G. *Principles of Polymerization*, 4th ed.; Wiley, 2004 (Ch. 2–3, 6).
2. Flory, P. J. *Principles of Polymer Chemistry*; Cornell University Press, 1953 (Ch. IX).
3. Rubinstein, M.; Colby, R. H. *Polymer Physics*; Oxford University Press, 2003 (Ch. 6–7).
4. Macosko, C. W.; Miller, D. R. *Macromolecules* 1976, 9, 199–206; Miller, D. R.; Macosko, C. W. *Macromolecules* 1976, 9, 206–211.
5. Stockmayer, W. H. *J. Chem. Phys.* 1943, 11, 45; 1944, 12, 125.
6. Mayo, F. R.; Lewis, F. M. *J. Am. Chem. Soc.* 1944, 66, 1594; Skeist, I. *J. Am. Chem. Soc.* 1946, 68, 1781; Meyer, V. E.; Lowry, G. G. *J. Polym. Sci. A* 1965, 3, 2843.
7. Pascault, J.-P.; Sautereau, H.; Verdu, J.; Williams, R. J. J. *Thermosetting Polymers*; Marcel Dekker, 2002.
8. Hoyle, C. E.; Bowman, C. N. *Angew. Chem. Int. Ed.* 2010, 49, 1540–1573. Nair, D. P. et al. *Chem. Mater.* 2014, 26, 724–744.
9. Denissen, W. et al. *Adv. Funct. Mater.* 2015, 25, 2451–2457 (DOI 10.1002/adfm.201404553); Denissen, W.; Winne, J. M.; Du Prez, F. E. *Chem. Sci.* 2016, 7, 30–38 (DOI 10.1039/C5SC02223A).
10. Montarnal, D.; Capelot, M.; Tournilhac, F.; Leibler, L. *Science* 2011, 334, 965.
11. Konuray, O.; Fernández-Francos, X.; Ramis, X.; Serra, À. *Polymers* 2018, 10, 178 (dual curing; DOI 10.3390/polym10020178).
12. Truong, N. P.; Jones, G. R.; Bradford, K. G. E.; Konkolewicz, D.; Anastasaki, A. *Nat. Rev. Chem.* 2021, 5, 859–869 (RAFT vs ATRP; DOI 10.1038/s41570-021-00328-8).
13. Moad, G.; Rizzardo, E.; Thang, S. H. *Aust. J. Chem.* 2005, 58, 379; Matyjaszewski, K.; Xia, J. *Chem. Rev.* 2001, 101, 2921.
14. IUPAC terminology: DOI 10.1515/pac-2021-0115 and DOI 10.1515/pac-2025-0490 (as provided in the project specification; consult for definitions of polymer and network terms).
15. IUPAC standard atomic weights (abridged), used for formula molar masses.

## 16. Extended reaction routes (WP4)

Acylhydrazone and oxime models count aldehyde/ketone and hydrazide/aminooxy motifs respectively, one water per event. Neutral boronic ester formation uses one explicitly declared non-overlapping chelatable diol motif per boronic acid, producing two water molecules. The methyl/ethyl ester routes count only the corresponding declared ester motif and release one methanol/ethanol respectively. The acyl chloride routes count one amine group or one OH per acyl chloride and release one HCl equivalent, without modeling acid scavenger salts. Activated 2-pyridyl disulfide exchange with thiol releases one 2-pyridinethione per new disulfide connection. These models address net bond-forming reactions, not arbitrary pre-existing network exchange; they do not predict equilibrium, reaction kinetics or attainable conversion. See the in-app registry and RELEASE_2.2.0-rc.1.md for route-specific limitations.
