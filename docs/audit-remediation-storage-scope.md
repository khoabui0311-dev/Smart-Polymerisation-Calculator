# Storage remediation scope — 2.2 release candidate

- Browser/local application storage remains quota limited. The 5-million-character budget is indicative, not a capacity guarantee. A 10,000-material browser library is explicitly excluded from the proposed pilot scope; owner acceptance is required before release. CSV imports are insert-only and transactional after successful persistence, and failed saves do not replace the previous database. Restore/reset requires an undo copy and a successful replacement write.
- Desktop live workspace is intended for larger research databases, with the existing 100 MB file limit. The synthetic 10,000-record native filesystem regression checks persistence, restart and previous snapshot only, not UI performance, full import/render or actual lab hardware.
- Use supported local filesystems with exclusive hard links and atomic rename (NTFS on Windows). Preflight checks exclusive creation, not all filesystem semantics. FAT/exFAT and network/cloud-synced folders are excluded. If media capabilities change, a failed daily backup must leave the live file unchanged.
- A stale/unknown lock is not deleted automatically. Save recovery copy creates an independent workspace on a supported volume; preserve the old file and lock until the owner can verify other writers are closed. No process-liveness or power-loss guarantee.
- Duplicate mutable IDs are rejected; reuse of chemical snapshot IDs inside different recipe lines is intentional.
- Advisory evidence must be reviewed on the exact candidate. npm audit is not restricted to production dependencies: React and renderer libraries are bundled from devDependencies; Electron is packaged separately. A zero production-only audit is not proof of security. Do not automatically force-upgrade dependencies.

All scope exclusions are proposals until owner approval. Do not publish without exact-head CI and independent requalification.
