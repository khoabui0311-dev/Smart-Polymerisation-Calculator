# Independent UX review of PR #12

Base `25a81bfdac977806fe6f3b55b6476d3418124d78`, head `f478dbcf92a80f52353a74e305eeb35aaa7adc3b`. Synthetic data only.
Verdict: **CHANGES REQUIRED** (one reproduced workflow blocker). Nothing in the PR branch was changed.

| Checkpoint | State | Result |
|---|---|---|
| CP0 | done | Head live, draft, no earlier verdict; review session differs from the author's. `AGENTS.md` is not in this head; read from another branch (`ea78084`) |
| CP1 | done | Chromium at 1366×768 and 1920×1080, each at 100/125/150 % equivalent: no sideways overflow, no page errors; keyboard and focus checked |
| CP2 | done | F1 blocker, F2 and F3 minor |
| CP3 | done | `src/engine`, `src/storage`, `src/io`, `electron`, `package*.json`, `.github` have the same tree hashes; finalized workspace identical in both builds. No CI run on the head |
| CP4 | done | Verdict posted on the PR |

- **F1 (blocker, new).** Refused reading in a new record, remove that material, weigh the rest: *Finalize record* does nothing, without a message, also after a reload. `finalize()` counts every stored key; `pending` counts only current lines.
- **F2 (minor, new).** "Pasted 3 masses (g)." stays when another record is selected.
- **F3 (minor, older behaviour in a new path).** *Enter purity of …* with `abc` or `-5`, then *Save material*: closes with no message; purity stays unknown and flagged.

`probe.mjs` holds the independent probes. Not tested: Windows, packaged desktop app, screen readers, real users.

## Delta review `f478dbc..97c174a297394dc7c814afca97fdc2388e097fd4`: ACCEPT (UX only)

- CP0: live head, one commit by the developer's session, handoff read, no earlier verdict on this head.
- CP1: F1 reproduced on `f478dbc`, fixed on `97c174a`; edge cases `f1undoReload`, `legacy`, `legacyUndo`, `crossRecord` pass.
- CP2: unit 467; e2e 21/21 (18/21 on `f478dbc`), 33, 12, 15, 11. Parity with the base identical. CI stopped before any test (artifact quota).
- CP3: verdict posted on the PR. Deferred: F2, F3. Not validated: Windows packaging, real data.
