# AGENTS.md — BuildWorks workspace instructions

Read this file, `STATUS.md`, `REMAINING-WORK.md`, `docs/TIMELINE.md` and **`ROUND-9-ROADMAP.md`** before changing the project. On context reset: read those files, inspect actual files, rerun the last smoke/acceptance command, and continue. Do not trust prior chat summaries over the filesystem and tests.

## Project paused — Round 9 is on the to-do list, not started

The project was paused after Round 8 qualification/cleanup on 2026-12-28. The next campaign is saved in **`ROUND-9-ROADMAP.md`**: “BuildWorks Round 9 — from a conversation to a believable shop rehearsal”, including the six Round 8 review findings (support versus proximity, under-stair rev 5 support, twin-wing collision attribution, physical assembly completeness/runners, money identity/unknown prices, screen usability), the storage-bench conversation acceptance journey, practical shop/manufacturer requirements and release evidence. When resuming, confirm the current canonical state first, then begin Round 9 on an in-place `round-9` branch here with isolated `data/round-9-candidate/` and `exports/round-9-candidate/` directories. Do not treat the preserved Round 8 build as the completed Round 9 work.

## Mission

Maintain BuildWorks as one coherent, general-purpose construction-planning workbench: object-driven design, inventory-aware cutting/shopping, moving-clearance checks, reusable assemblies, a primary shed candidate-search scenario and a modular workbench accepted alongside planter/deck box/shed. Keep unrelated Desktop folders untouched.

## Canonical build folder (owner cleanup 2026-12-28)

- `C:\Users\Owner\Desktop\Projects\BuildWorks` is the **single canonical repository, source tree and runnable build folder** for the current build and every future round. Do not create sibling `BuildWorks-Round-N` folders, copies elsewhere on the Desktop or extra worktrees.
- Develop each new round on its branch **in place** in this folder (switch/checkout the round branch here; keep prior work reachable through local branches/commits). Do not leave the latest build only in a sibling worktree.
- Keep isolated candidate inputs/outputs inside this folder: `data/round-N-candidate/` and `exports/round-N-candidate/`. Never put runtime data, secrets or generated build folders outside `BuildWorks` or overwrite the original live `data/buildworks.json` and live exports.
- The Desktop shortcut `BuildWorks.lnk` points to `C:\Users\Owner\Desktop\Projects\BuildWorks\BuildWorks.cmd`. Build/run the active candidate from this folder and stamp `/api/health` and the served UI with its actual local commit.
- Operational history lives in the append-only ledger `docs/TIMELINE.md` (append new dated entries; never rewrite prior entries). Keep current docs and evidence compact: no resurrected `docs/round-2…7` trees, no duplicate evidence/screenshot/archive copies, and no stale logs/zips/backups/build caches in the working tree. Current qualification summary is `docs/QUALIFICATION.md` plus `docs/round-8/qualification/`.

## Non-negotiable engineering rules

1. **One authoritative model.** The web UI, CLI, provider tools, reports and tests all go through `src/engine/`. Never create a separate BOM/shopping list or per-category store/UI/allocator. Model edits go through `applyOperations` (atomic, validated) or server `Store` revision methods.
2. **Do not fake results.** Never claim live AI when the local parser ran; label modes. Never invent prices, product numbers, URLs, stock or code approvals. Keep sample estimates, verified identity (price/stock unknown) and manually entered values distinct. No secret keys in source, logs, exports or responses.
3. **Preserve constraints.** Hard constraints (no sheet rips, hard zero sheet cuts, only-owned-tools, area bounds) are never silently relaxed. A relaxation must be quantified, explicitly accepted, and recorded.
4. **Complete outputs.** Any calculation must flow from the same revision: 3D, plan/elevations, cut list, cut maps, purchases, stock usage, steps, validation, report and exports. Never edit generated outputs by hand.
5. **Fit checks happen before rounding.** Engine units are inches/lb/lb-per-square-foot/degrees; nominal vs actual dimensions are separate. All fit/collision/deflection decisions use unrounded numbers.
6. **Honest statuses.** Geometry, stock, shopping, availability, structural, code and tools are independent. Jurisdiction and local availability stay unresolved unless actually resolved. Construction-ready is withheld. Unimplemented checks are not passes.
7. **No external actions without authorization.** No purchases, no posting plans to third parties, no publishing/pushing without the user's explicit authorization (this task authorized creating the GitHub repo `buildworks`).

## Where things live

- `src/engine/` pure deterministic model, component generators, rules, allocator, solver, operations, parser, reports.
- `src/server/` Express API, file store/revisions, provider client/chat, exports.
- `src/web/` React UI and Three.js viewport.
- `src/cli/` agent/terminal commands.
- `tests/` Vitest suites (`engine.test.ts`, `acceptance.test.ts`, `v2.test.ts`).
- `scripts/` launchers (`start.ps1`, `stop.ps1`, `setup.ps1`), `smoke-ui.mjs`, `acceptance.ts`. Root launchers: `BuildWorks.cmd`, `Start BuildWorks.cmd`, `Stop BuildWorks.cmd`, `Repair BuildWorks.cmd`.
- `docs/` screenshots, evidence, `INTEGRATIONS.md`, `QUALIFICATION.md`.
- Runtime data (not committed): `data/`, `exports/`, `logs/`.

## Standard verification before claiming done

```
npm run build
npm test
npm run acceptance
# with the server running on 8787 and data seeded for a clean UI flow:
node scripts/smoke-ui.mjs
```

For a clean UI qualification flow, stop the server, remove/reset `data/buildworks.json`, start via `BuildWorks.cmd` (or `npm start`), and run `node scripts/smoke-ui.mjs`. Smoke intentionally mutates the app state (revisions, library, chat). After testing, leave the app running on the best accepted example with the shopping checklist accessible.

## Adding a project family

1. Add/adjust declarative category/blueprint knowledge in `src/engine/templates.ts`.
2. Add parametric component generator(s) in `src/engine/components/` using `Builder`, `addBayInsert`, shared part/motion/model/step primitives. Prefer composition/reuse over category-specific code.
3. Add validation model types/rules only if the family needs new physics/coverage checks; otherwise reuse existing structural/ergonomic/clearance/inventory validators.
4. Add catalog/tool entries as needed (label estimates honestly).
5. Add engine/acceptance tests and a library-reuse scenario where applicable.

## Style

- TypeScript strict for app/server/engine/CLI (`tsc -b`); keep tests type-clean when touched.
- Keep functions pure/deterministic where practical; avoid global state (note `evaluate.ts` uses a single-threaded active-project bridge for `GenContext`).
- Prefer editing existing files with targeted changes. Never delete unrelated user work.
- Do not add large dependencies without license/compatibility review recorded in `docs/INTEGRATIONS.md`.

## Known sharp edges

- `src/engine/components/helpers.ts` `addBayInsert` is shared by workbench and cabinetry; changes affect both.
- Sheet allocator must only fit parts into bins matching material **and** thickness; kept in `inventory.ts`.
- Linear purchase keys include trim allowance in `Builder.linearPart`; stock matching uses part length + allocator-side trim/kerf.
- Constraints in `shed` apply to the whole project when enabled; the workbench-inside-shed reuse scenario explicitly allows sheet rips.
- `.dock-body > * { flex-shrink: 0 }` is required so results tabs scroll rather than crushing cards.
- PowerShell launcher `.ps1` files must stay ASCII-only (Windows PowerShell 5.1 misreads BOM-less UTF-8 dashes as smart quotes and fails parsing).
- Batch file `Start BuildWorks.cmd` is a valid double-click from Explorer, but from cmd use `BuildWorks.cmd` (`cmd /c "Start BuildWorks.cmd"` is interpreted as the built-in `start` command).
- Server commit allows `setLocked` through typed operations; direct PUT saves must still reject locked projects.
