# STATUS — BuildWorks

Last verified: 2026-12-27 (local Windows machine, Node v26.13.1, npm 11.20.0, branch `round-2`). **Round 2 + 2.2 campaign integrated**: connection library, floor/finish buildup, physical journal/cut-short recovery, preview/alternatives, revision Q&A, exact 3D SAT/collision contacts, solid section caps, explicit shed fastener takeoff, material overrides, populated drag/drop palette with human figures, bidirectional BOM/fabrication/assembly view, interactive mechanism operation, extra tests/evidence. Earlier Round 1 / revision-2 journeys remain in the suite.

## Current state

Working application implemented, tested and runnable. Loopback-only Express server serves the React/Three.js frontend; project state persists in `data/buildworks.json` (atomic writes + backup); physical events persist in the same workspace state under `journal` (append-only, independent of design undo). The accepted shed, user projects, shortcuts and launchers are preserved. Runtime automation used separate data dir and port 8799.

## Implemented and exercised

- **Engine/model:** 9 parametric component families → 16 blueprints/categories; typed Project fields for `buildUp`, `connections`, `materialOverrides`; ExistingObject reference/owned/confidence/meta fields.
- **Connections:** Simpson LUS26Z nail and SD screw schedules, double vs single-ply carrying member, coating/exposure rules, demand/capacity, exact takeoff, retail package rounding, connection card + SVG, source register/conflicts, strict wrong-fastener/mix/swap rejection; 12-hanger example project.
- **Floor buildup:** layer arithmetic, fixed/locked datum conflicts, rigid-envelope door interference, boundary-stop/trim-door/thinner-layer/unlock alternatives, exterior framing reference, step check, moisture suitability unresolved, report + before/after section + print sheets, shopping propagation.
- **Physical journal:** cut/short/install/salvage/measure/correct/recover/acquire/damage/return events, duplicate `sourceId` idempotency, offcut single-use conservation, recovery plan (offcut → shop stock → minimum purchase), as-built measures, export file.
- **Preview/alternatives/Q&A:** non-committing preview/commit/discard/stale conflict, alternatives for shed/connections/casters/store cuts/buildup, revision-grounded deterministic answers (why/use instead/what if own screws/before closing/return-trip/measurements/buildup), owned-quantity operation that reduces shortfall.
- **Inspection:** full 3D SAT including rotated/pitched boxes; same-component internal clashes reported with explicit bounded contact rules; casters included; mid-swing and reference-figure warnings; solid section caps in 3D and print, declared voids open, coincident faces skipped.
- **Shed completeness:** sheathing thickness/actual size driven by sheet spec + material override; purchases now include framing/sheathing/roofing nails, deck screws, structural joist-to-skid screws with counts; `shopping.csv` includes stock/owned-covered rows; report material sourcing ledger explains skids (2 stock + 1 buy) and deck panels (2 stock).
- **Palette/objects/figures:** 50-card palette in typical project (parametric modules, saved assemblies, 30+ presets: totes/storage, tools, outlet/obstruction, vehicles, four figures, stock boards/sheets, representative CMU references); alias + metric search, favorites/recent, drag/drop to Plan and 3D, click-to-place; procedural 3D figures + plan/elevation presence; reference objects never generate purchases or construction collisions.
- **BOM view:** purchased/shop-stock cutting layouts with dashed cuts, kerf, end trim, retained edges, remnant/waste, dimensions, cut order, physical status; stable labels `P###-n`; component list, step/hardware links, timeline, exploded 3D slider; bidirectional selection synchronization with 3D/selection inspector.
- **Operate:** interactive pose slider/play/hold-max for drawers/doors/bins/totes/tray/shed door with actual moving solids, per-pose collisions, boundary/object/limiting reason, sampled uncertainty, dual held motion, explicit illustrative-fidelity labels.
- **Existing earlier scope:** workbench/planter/deck box/shed acceptance families, inventory allocator, moving clearances, solver, reusable assemblies, portable/frozen checklist + idempotent tick reconcile, reports/exports/ZIP, CLI, launchers, corrupt backup recovery, loopback/security guards.

## Verification snapshot

- `npm run build` — passes (`tsc -b` + Vite; chunk-size warning only).
- `npm test` — **58/58 passed** across 5 files (`engine` 16, `acceptance` 8, `v2` 10, `round2` 17, `round22` 7).
- `npm run acceptance` — **21/21** checks; regenerates `docs/evidence/acceptance-latest.*` and `docs/examples/shed-tennessee-accepted/` (15 files + ZIP, includes `physical-journal.json`).
- `node scripts/smoke-ui.mjs` on clean seeded data — **53/53**, zero console/page errors (`docs/evidence/ui-smoke-run.log`, screenshots 04–26).
- `node scripts/smoke-round22.mjs` on clean seeded data (after old smoke) — **41/41**, zero console/page errors (`docs/evidence/ui-smoke-round22.log`, screenshots 27–35).
- Launcher lifecycle verified previously on this installation: start from path with spaces, second launch reuses instance, stop removes server; no launcher script changes invalidated it.
- Evidence/report: `docs/QUALIFICATION.md`, `docs/round-2/report.md`, `rule-coverage.md`, `source-register.md`, `fixtures.md`, `export-manifest.md`.

## Open/unresolved

- No live AI provider key was present; deterministic revision Q&A ≠ free-form AI. Provider tool loop success path untested live.
- No live retailer pricing/stock; catalog contains sample estimates, observed listing snapshots and verified identities with unknown prices; local stock unconfirmed.
- Shed/floor local jurisdiction, site loads, drainage/frost/soils, permit/zoning, final exterior/door/roof products, uplift connectors and sealed engineering review remain unresolved.
- Round 2.2 unsupported/partial: manufacturer-specific Blum/TANDEM/side-mount kinematics and drilling sheets; tool-body access; window opening/flashing engine; deck DCA 6 engine; CMU/ICF wall/course takeoff; plan/kit import; provisional drag ghost/snap/align/distribute/keyboard nudge; full mobile workspace; certified guillotine cut sequence / offcut auto-inventory; oblique 3D section planes.

## Next safe increment

Implement one qualified manufacturer hardware system (e.g., Blum CLIP top 150°/155° or TANDEM 563H) end-to-end with published linkage/pose data and drilling sheets, plus a continuous/sampled tool-body access check; then a guillotine cut-sequence planner with offcut inventory carry-forward and window/deck engines from verified current official sources.
