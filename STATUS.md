# STATUS — BuildWorks

Last verified: 2026-12-27 (local Windows machine, Node v26.13.1, npm 11.20.0). **Revision-2 brief addendum integrated** (garage rolling-tote workbench journey, explicit store straight-cut tradeoff, portable/frozen checklist + tick reconciliation, issue focus, recovery/substitution tests, launcher fixes, desktop shortcut).

## Current state

**Working application implemented, tested and runnable.** The server is a single loopback-only Express instance backed by `data/buildworks.json` (atomic writes + backup); the React/Three.js frontend is built into `dist/web` and served by the same process. Primary acceptance flows pass through both the engine/API tests and the browser UI smoke script.

## Implemented (tested)

- General component architecture: 9 parametric component families → 16 blueprints/categories in 13 categories (workbench incl. replaceable top + tote bay + transport, planter, deck box, gable shed, table, shelving/bin rack, base/wall cabinet, French-cleat tool wall, equipment enclosure, garage rolling-tote fixture, garage starter/blank, residential shell/custom).
- Shared storage-bay primitive used by workbench and cabinetry (drawers, doors, adjustable shelves, removable bins, slides, hinges, pulls, pins, shelf deflection/slide-load checks).
- Object-driven design: existing objects with product URL, measured dims, placement/rotation/elevation, required clearances; collisions and keep-clear intrusions; quick-add presets.
- Inventory allocator: MaxRects sheet packing with kerf/actual sizes/material+thickness matching/grain orientation; linear FFD with kerf, trim allowance, exact-length factory-end handling; independent audit (`auditPlan`).
- Moving clearance envelopes and checks: drawers, doors, hinged/lift-off lids, removable bins/trays/panels, casters, access zones, room boundaries, other modules and existing objects.
- Structural/ergonomic/safety checks: work surface, shelf, rafters, floor joists, casters, slides, bearing pressure, wall mount, anti-tip, door clear opening, panel coverage, ergonomic height/reach/knee.
- Shed bounded solver: 61 evaluated candidates in the default scenario, 10 feasible (zero-rip), hard-rule rejection reasons, three objective rankings, quantified relaxations, explicit acceptance flow; default best 8×8 framed 2x4 rafters, 10 field-cut sheet parts, 0 rips, ~$1,039.68 checkout (with seeded stock; figures recomputed live). Explicit store straight cuts (`allowSupplierCuts`, `maxSupplierCuts`) make 8×10 feasible with 2 outsourced rip parts + $10 fee line; original option preserved.
- Revision-2 garage journey: `garage.rolling-totes` blueprint + local parser flow; 3-across × 2-high tote bay with real fit check (fails at 36 in: 25.375 in clear vs 31.25 required; passes at 42–43 in), replaceable hardboard top, clamp overhang, owned 4.5 in casters $0, transport-doorway check, left/right copy override and drawer-end move.
- Portable offline phone checklist HTML, frozen shopping revision snapshot (HTML+JSON + fingerprint), and reconcile ticks JSON into revisioned shopping state; exported bundle includes `shopping-checklist.html` (now 14 files + ZIP).
- Reusable assemblies: save snapshot via UI/API/CLI; insert into garage/residential/inside shed; snapshot parts/motions/steps included in analysis.
- Shopping checklist: department groups, prices/confidence/links, pack rounding, owned/packed/unavailable/substitutions, stock usage, savings, tools, pre-departure warnings; apply-usage-to-inventory.
- Inventory/Catalog/Library/Exports pages; catalog edit/add/import CSV; stock add/edit; library delete/insert.
- Revisions: snapshots, undo/redo, restore-as-new, fork, lock/unlock, history list, diff (geometry/cost/cuts/tools/checks/constraints).
- Conversation: key-free limited local parser (clearly labeled) + tested error paths; DeepSeek/OpenAI-compatible provider tool loop implemented for env-key setups (no live paid key available in test run → **live model success path not exercised**).
- Reports/exports: Markdown report, checklist, CSVs (cut list, shopping, cut map), plan SVG, elevations, cut maps, print HTML, OBJ, project JSON, ZIP bundle; open-folder & download APIs.
- Launchers: `Start BuildWorks.cmd`, `Stop BuildWorks.cmd`, `Repair BuildWorks.cmd`; PowerShell scripts handle existing instance detection, build, single supervised process, health wait, logs, stop. Desktop shortcut created.
- CLI: `projects, blueprints, show, create, apply, chat, validate, candidates, undo, redo, revisions, restore, fork, constraint, export, render, inventory, apply-inventory, catalog, library, provider, report`.
- Security/robustness: loopback binding, same-origin mutation check, atomic operations, optimistic revision check, corrupt data backup recovery, server-side key handling.

## Verification snapshot

See `docs/QUALIFICATION.md` and `docs/evidence/` for exact commands/results. Latest:
- `npm run build` — passes (`tsc -b` + Vite build).
- `npm test` — 34/34 passed (3 files: engine, acceptance/API, v2 journeys/regressions).
- `npm run acceptance` — 21/21 checks passed; evidence in `docs/evidence/acceptance-latest.md`; example bundle in `docs/examples/shed-tennessee-accepted/` (14 files + ZIP).
- `node scripts/smoke-ui.mjs` — 53/53 passed on clean seeded data (Chromium headless via Playwright-core); screenshots 04–26 in `docs/screenshots/`.
- Launcher lifecycle — verified start from a path containing spaces (junction), second launch reopened existing instance (1 node server, no duplicate), stop removed server and health went down; final server left running at http://127.0.0.1:8787 (PID in `data/server.pid`).
- Lifecycle/CLI qualification — see `docs/QUALIFICATION.md` (filled by final acceptance run).
- Exported example bundle — under `docs/examples/` and `exports/`.

## Open/unresolved (by design or genuine remaining work)

- Local city/county, site wind/snow/seismic/soil/drainage/frost, permit/zoning, final exterior/door product selections remain user/official inputs; the app keeps them open and never auto-approves.
- Sample catalog prices/stock are not live; only product identity for two Lowe's items and LP OSB panel size were verified from public pages/snippets.
- No provider key was available for a live AI call; provider tool loop and error handling are implemented/tested only on the no-key/network-error/disabled paths.
- Roadmap families not implemented: single-slope shed roof, decks, ICF, houses.
- Cut-off inventory return, certified cut sequence, and automatic library-snapshot updates are not implemented.

## Next safe increment

Implement the append-only physical event journal and cut-short reallocation workflow (v2 day-in-the-life gap), then provider tool-loop success test via a local mock OpenAI-compatible server.
