# Independent delta review of PR #13, `7c0d62c..8cfa7770bf6b5c4cb44069ac7ca928d2436b8a1a`: ACCEPT (UX only)

Synthetic data. PR branch not changed. B1, F1, F2 reproduced on `7c0d62c` and fixed; F3 to F6 fixed. No blocker.
Deferred: G1 (non-finite weighed mass blanks the Weigh tab of that recipe, same on `97c174a`), G2 (long lot at 150 %).
Tests: unit 493; recipe-setup 28 (20 on `7c0d62c`), recipe-weighing 21, data-integrity 11, workflow 33, walkthroughs 12, human 15.
Six examples weighed, finalized and reloaded: identical in `97c174a`, `7c0d62c` and `8cfa777`.
CI, Windows and the desktop app: not run, unverified. Usage of the probes: first line of `probe.mjs`.
