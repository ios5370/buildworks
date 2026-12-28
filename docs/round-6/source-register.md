# Round 6 source register and claim status

Date: 2026-12-27/28. Branch `round-6` local only, not pushed.

## Inputs from the owner/archive
- `BuildWorks-Round-6-Fixes.zip` (extracted privately to the temp kit): `START-HERE.md`, `BuildWorks-Round-6.md`, `roof.patch`, `check.mjs`, `sweep.mjs`, `BuildWorks-R6-Probes.mjs`, `fragment-test.mts`, results text. `roof.patch` was applied to a separate worktree and audited/corrected; `fragment-test.mts` was not relied on as a test — production generator + independent packet tests replace it (`tests/round6.test.ts`).

## Packages / assets
- **No new runtime or dev dependencies.** Existing pinned React 19, Three.js 0.188, Express 5, JSZip, Vite, Vitest, TypeScript, tsx, lucide-react, Playwright-core and Round 5's `polygon-clipping` 0.15.7 (MIT runtime), `three-bvh-csg` 0.0.19 (MIT dev benchmark only) remain. No external assets, models, fonts or data feeds were downloaded or bundled.
- New catalog entries (`blum-clip-top-155-71b7550`, `side-mount-runner-18`, `blum-tandem-563h-18`, `leveling-foot-set4`) are **planning references with sample prices**, not verified product data. Notes on each entry state that current manufacturer installation instructions, drilling positions, clearances, load/cycle ratings and fastener schedules were NOT verified in this build. No live retailer stock, price or lead time was queried. No manufacturer approval or code adoption is claimed.
- No live hosted model was called: no authorized provider key was present. The external coding-agent CLI route was exercised with typed operations; existing local mock-provider tests remain labeled simulated only.
- Measured dims/slope/drill profiles for the novel bench are **labeled synthetic qualification inputs**, not the owner's actual measurements. Tote sizes, car envelope, slope 1.25% and leveling range 1.5 in must be measured/verified on site.

## Original work vs external sources
- Composed assembly generator/operations, composed analysis, roof/deck/readiness/ply extensions, installed contact verification, auditor checks, cross-sheet reassignment, UI deck/readiness/live summary, tests and docs are original repository code authored in Round 6.
- No source code was copied from the packaged candidate patch beyond applying/owning the provided diff; all behavioral corrections are in the repository history diff vs `85258f6`.
- Previous Round 2–5 source registers remain in force for connection/hardware leads, envelope planning values, catalog sample estimates and unverified research leads. None were upgraded to verified evidence in Round 6.

## Claim status
- Deterministic engine tests, build, acceptance, probes, browser qualification and artifact audits were run on the final local worktree and are reported in `report.md`/`transcripts/final-verification.txt`.
- Unresolved: live hosted model, live retail/rental data, current manufacturer instructions/kinematics/drilling, local code/jurisdiction/site/sealed engineering, full accessibility/touch/print-scale audit, window/deck/CMU/ICF continuation.
