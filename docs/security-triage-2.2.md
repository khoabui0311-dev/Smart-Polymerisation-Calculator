# Security triage — 2026-12-15

Frozen functional candidate: 2c1ce425d3fe96c152b2d262e0ab96a188f99200. CI 49515331441 passed preview and Windows including actual upgrade from 1.4.0-rc.2, packaging, restart, uninstall/reinstall, display scaling and checksums. Unit tests 311/311; browser 33+12+15 steps.

## Exact lockfile and npm audit
Audit on that SHA reports 15 vulnerable package entries (12 moderate, 1 high, 2 critical), including transitive parent entries; not 15 independent exploits.
- Critical: vitest 3.2.7 -> tinypool 1.1.1; GHSA-5gmw-xhrv-c9v3 and GHSA-85c8-ppgw-ccpr. Vitest mocker 3.2.7 also GHSA-82fw-gwwq-j7x9 and GHSA-qxg6-89mg-rqv8. These are test tooling, not expected in the packaged renderer. No exploitability claim for CI; keep test inputs trusted and test server loopback-only.
- High: tar 7.5.24 through app-builder-lib and node-gyp. Archive extraction during build is a supply-chain risk. No evidence that this library handles user recipes in the installed app. Do not feed untrusted archives to packaging. Trial patched 8.0.2 separately; both parents currently request 7.x, so compatibility must be established.
- Moderate: packaging dependencies (glob/minimatch, asar, universal, rimraf, temp, builder and related packages), plus mocker. Do not downgrade electron-builder automatically merely because npm suggests a breaking downgrade.
- Exact advisory links and ranges are in the CI log and dependency-advisory-evidence artifact. Public sources: https://github.com/advisories/GHSA-85c8-ppgw-ccpr ; https://github.com/advisories/GHSA-qxg6-89mg-rqv8 ; https://github.com/advisories/GHSA-7c32-79xj-j3jp .
- Electron 45.7.0 pinned in lockfile; inspected public advisories GHSA-9vrx-2w5f-5mw4 and GHSA-5q23-9fhh-mfv4 are fixed by 45.0.0-beta.6 and 45.1.0 respectively; the latter also concerns registerSource, not the current protocol.handle implementation. Not a complete Chromium/Electron CVE clearance.

## Defense in depth
Installed desktop app receives a restrictive response-header CSP, no external scripts or frames; print children cannot navigate or open more children and preload is restricted to the main packaged document. Main-process workspace validation now rejects malformed nested structures and duplicate mutable IDs before writing; this mirrors the primary renderer structural checks, not a complete semantic validator of every historical snapshot. Web-hosted build CSP remains a separate deployment requirement.

## Dependency trial
A read-only separate CI job generates a candidate lockfile for vitest 5.1.2 and tar 8.0.2, uses npm ci and tests/builds on that exact generated lock; uploads lock and audit evidence. No automatic changes to the tracked lockfile or release branch. Do not integrate until full compatibility and exact-head CI pass. Remaining moderate findings and package contents need independent review. No release authorization.
