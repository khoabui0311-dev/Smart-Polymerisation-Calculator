# Final hardening and bibliographic identity check

Base: b8c9cb003ef28847b048e3d7132cce6a6d082042. Final hardening is on a separate branch so the in-progress Windows CI on the previous candidate is not cancelled.

## Reference check — 2026-12-15
The following seven DOI/title pairs from the independent audit were matched against public publisher or bibliographic records. This verifies bibliographic identity, not every mechanistic claim, parameter, or full-text derivation.

| DOI | Matching public record | Scope |
|---|---|---|
| 10.1002/pol.20210126 | [Wiley](https://onlinelibrary.wiley.com/doi/abs/10.1002/pol.20210126) | Click chemistry strategies for functional macromolecules |
| 10.1002/pola.28260 | [PubMed](https://pubmed.ncbi.nlm.nih.gov/27917019/) | Dynamic covalent polymers |
| 10.1039/D0PY01215G | [RSC](https://pubs.rsc.org/en/content/articlehtml/2020/py/d0py01215g) | Pyridyl disulfide exchange |
| 10.1002/chem.202401728 | [Wiley](https://chemistry-europe.onlinelibrary.wiley.com/doi/full/10.1002/chem.202401728) | Acylhydrazone reversible polymers |
| 10.1016/j.eurpolymj.2014.03.011 | [EPA HERO](https://hero.epa.gov/reference/12144239/) | Secondary amines and cyclic carbonates |
| 10.1002/marc.201900359 | [Wiley](https://onlinelibrary.wiley.com/doi/abs/10.1002/marc.201900359) | CuAAC review |
| 10.1021/acsmacrolett.2c00255 | [ACS](https://pubs.acs.org/doi/abs/10.1021/acsmacrolett.2c00255) | Masked primary amines and vitrimer flow |

PMC8347837 matches the furan/maleimide stoichiometry article (Polymers 2021, 13, 2522; DOI 10.3390/polym13152522). PMC8369847 was subsequently matched through [PubMed 34402603](https://pubmed.ncbi.nlm.nih.gov/34402603/): Bhagia et al., ChemistryOpen 2021, 10, 830–841, DOI 10.1002/open.202100171. Classic references and full scientific applicability remain subject to independent review.

## Remaining scope / design decisions
- A-2: defer broad UI component refactoring until after the pilot; no feature expansion.
- A-3/A-4: explicit activation/import/replacement persistence state and fail-closed recovery now implemented; full storage-service redesign deferred. Review undo/failure edge cases independently.
- L-1: renderer validation remains the primary schema gate; native main-process schema parity still open.
- L-2: no guarantee against sudden power loss; no Linux directory fsync guarantee. Use backups.
- L-3: daily workspace snapshots are intentionally not pruned, up to 100 MB each; monitor disk usage and archive backups manually.
- L-4: print HTML now declares a script-denying CSP and disconnects opener before writing. Main application CSP and native child-window restrictions still require a separately verified change; no claim of complete XSS mitigation.
- L-5: production DevTools are available for local troubleshooting; do not paste untrusted commands. No remote content is intended.
- npm advisory JSON is already collected; this change adds a compact advisory summary to CI logs. Security review not cleared until actual vulnerable paths and runtime/build applicability have been assessed. Do not force-upgrade dependencies.

No scope exclusion constitutes owner approval. Do not release until exact-head CI and independent audit.
