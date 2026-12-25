# PolyLab AI 2.2 — WP4/WP5 candidate

Baseline: 2.1.0-rc.1, commit de9c7c128124465a7a68f78a6cd1b0e2ad0a688d (previous CI passed).

## WP4 — reaction library

The additions are explicitly scoped ideal site-balance models, not experimentally validated reaction kinetics:
- Acylhydrazone (carbonyl + terminal hydrazide) and oxime (carbonyl + aminooxy): one water per linkage.
- Neutral boronic ester formation: one independent chelatable diol motif and one boronic acid, two waters per linkage.
- Methyl / ethyl ester transesterification with alcohol: methanol / ethanol respectively. Generic ester groups are not reactive methyl/ethyl ester sites.
- Acyl chloride + primary/secondary amine or alcohol: one HCl equivalent per linkage. Acid scavenging, hydrolysis and salt mass/fate are separate from the model.
- Activated 2-pyridyl disulfide + thiol: 2-pyridinethione leaving group. General oxidation of thiols and exchange of an existing network are not predicted.

Fourteen new reaction-specific reference cases cover site ratios, byproduct and retained mass, residual sites, products, ideal gelation and rejected generic motifs. The line-resolved ledger prevents group depletion on unassigned materials, preserves independent populations, and rejects ambiguous simultaneous or multistage transformations. Intact NH2 or other multisite group fractions are withheld when they cannot be inferred. No allocation of newly produced groups to molecules, selectivity kinetics, coupled network predictions or general ionic/radical homopolymerization predictions are claimed.

## WP5 — live desktop data folder

Settings → Backup & restore → Live research workspace:
- **Create live workspace…**: choose a local directory, create `polylab-workspace.json` exclusively from the currently loaded data, and keep the previous database at its original location.
- **Open live workspace…**: select an existing JSON workspace or full backup; validate schema before explicit confirmation and switch.
- **Return to local storage**: flush the file, remove only the location preference, and reopen the previous application database. The live file and sidecars are kept.
- Every committed change saves directly to the chosen file. Native atomic same-directory replacement, a previous-revision sidecar `<file>.previous.json`, and a separate persistent undo sidecar `<file>.before-restore.json` protect routine operations. File content hash and exclusive short-lived write lock reject detected external modification or competing writers.
- The location is remembered in the per-user app profile. A missing, inaccessible, invalid or newer-schema remembered file blocks editing and prompts recovery instead of opening an empty database.
- The desktop renderer has no arbitrary filesystem access. File paths are selected through native dialogs; the main process owns the active file. Browser mode retains localStorage and JSON exports.

Scope: single user, local disk, maximum 100 MB per workspace. Exclusive initial file creation needs local filesystem hard-link support (e.g. NTFS). Do not use shared network/cloud-synced folders for concurrent editing; no distributed locking or merge engine. A stale write lock after a crash requires manual inspection/removal. Atomic replacement and one rolling previous revision are not a substitute for independent dated backups or protection against disk failure. File-mode saves are synchronous and may slow very large datasets. The installer remains unsigned.

## Final hardening

- A dated snapshot of the pre-change database is created on the first changed save of each UTC day, in `<workspace>.backups/YYYY-MM-DD.json`. Earlier dated snapshots are not automatically deleted.
- If the live file is externally modified or inaccessible, Settings shows **Save recovery copy…** after a failed save. Select a new empty local folder and explicitly confirm; the in-memory edits are saved as a new exclusive workspace, the original is not written, and PolyLab switches to the new copy.
- The ideal critical gel threshold is not treated as a finite post-gel network. At exactly full conversion of a balanced linear A2+B2 feed, no finite Mn is asserted. For branched molecules carrying A and B on the same line, the pre-gel molecule-counting prediction is withheld when the pre-gel assumption cannot be established.
- The nominal crosslinker count uses total functionality per molecule, not separate A/B counts. Stoichiometry-only models suppress tagged gel-state items as well as network-property values.
- Daily snapshots and rolling backups on the same disk do not protect against disk loss. Periodically export a dated full backup to a separate physical storage location. No automatic deletion of dated snapshots: monitor available disk space.

## Release gate

Verify the exact final commit with the browser and Windows workflow. Unit tests include real filesystem cases; Electron tests exercise migration, autosave, reopen, switch, restore/undo, missing-file recovery and return to preserved local data. Do not publish an unverified installer or infer experimental validation from analytical tests.
