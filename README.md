# BuildWorks

**Construction planning workbench — object-driven design, inventory-aware cutting/shopping, moving-clearance checks, interactive 3D, and an agent interface.**

BuildWorks is a local-first web application (TypeScript + React + Three.js + Node/Express) for designing furniture, workbenches, workshop infrastructure, cabinetry, shelving, storage systems, planters, deck boxes/storage benches, equipment enclosures and a detached storage shed. Every family uses the **same typed project model, component engine, clearance/collision rules, load checks, stock allocator, catalog and report pipeline**.

> **Status: DRAFT planning tool.** Prices are sample estimates unless explicitly marked verified; live store stock is never claimed. Local jurisdiction/site review and qualified engineering review remain unresolved. BuildWorks does not stamp, approve or certify any design for construction.

## Run it

Double-click **`BuildWorks.cmd`** (or the Desktop shortcut **BuildWorks**, or **`Start BuildWorks.cmd`** from Explorer) in this folder. It installs pinned dependencies if needed, builds if needed, starts one supervised loopback-only server, waits for its health check, and opens your browser. Running it again reopens the existing instance instead of starting a duplicate. Use **`Stop BuildWorks.cmd`** to stop the server (projects are saved) and **`Repair BuildWorks.cmd`** to reinstall, rebuild, run tests and restart.

Requirements: Windows 10/11, Node.js 20+ (tested on Node 26.13.1), npm, a modern browser with WebGL. See **`START-HERE.md`** for a guided tour, provider setup, examples and recovery.

## Round 4 additions - what did the software actually verify?

- **Independent auditor blind spots closed:** every export now writes fabrication manifest **v2** while the standalone auditor still verifies legacy **v1** packets (unknown versions return `PACKET_VERSION_UNSUPPORTED`). New checks cover stock capacity/identity/usage, sheet + linear cut order, installation prerequisites and unit coverage, room bounds and contact-graph connectivity, project-derived obligations, stale `shopping.csv` fingerprint binding, material qualification, and replay of v2 sheet cut plans. Read-only mutation probe on the frozen Round 3 packet: baseline PASS 0/0; **20/20 mutations rejected** (was 12/20) including all 8 former blind spots, each with a specific code and affected IDs. All 12 prior rejections and legitimate counterexamples remain covered by `tests/round4.test.ts`.
- **Derived material/use qualification:** treated lumber on ground-contact skids derives ground-contact treatment + exterior exposure, cedar derives species + exterior, grade-dependent rafters require their grade, OSB sheathing missing span-rating evidence stays a non-blocking warning (placeholder text is never "verified"), nonstructural parts need no structural fields. Blocking requirements are enforced in the allocator before scoring; qualification propagates into inventories, demands, manifest and auditor. Seeded projects show only non-blocking OSB span-rating evidence warnings; a dimensionally exact above-ground 4x4 is rejected for ground-contact skids.
- **Geometry-derived physical envelope (no defect switches):** wall/opening/insulation-piece/obstruction/penetration/lap/eave rectangles produce measured missing/net/installed areas, gap rects, blocked weep band width/area, unsealed air gaps, reverse/short laps, pinched/closed eave passages and window/door review obligations. Evidence classes (inferred/unsupported/measured/scenario-only) are labeled in UI and exports. Overlays appear in 3D, Plan SVG and exported plan; Water & Heat shows wall elevations with source badges and exact rectangles. Seeded example **Workshop wall — physical envelope diagnosis & repair** keeps diagnosed rev 1 beside repaired rev 2. Move the real obstruction or restore the piece and the finding resolves; scenario defect flags are test-only.
- **In-app independent audit:** Audit mode/tab on the committed packet with readiness text, five packet categories + explicit NOT ESTABLISHED code/engineering/physics card, exact checks exercised (27 on v2), limits, click-to-select unit/part/stock, measured discrepancy and Preview corrected revision (known accessory/obligation fixes only; evidence/qualification gaps are refused explicitly, never invented). Nothing is committed until the normal preview is accepted; frozen packets and purchases stay intact.
- **Physical sheet cutting order (guillotine):** separate from allocator placement numbers: split/trim cuts across the remaining piece, kerf bands, retained factory edges and waste strips, independently replayed by the auditor. A 6x6 pinwheel that packs but cannot be cut by full straight cuts is rejected; a verified alternative is found. Real allocator output contained interlocked sheets (workbench 3/5, garage-workshop 4/10); 5 were auto-rearranged to cuttable layouts on the same stock, 2 remain blocked and are reported with blocking IDs (`CUT_SEQUENCE_NOT_GUILLOTINE`). Cut list, BOM card, report, manifest and phone page show the physical order.
- **Workspace + print/phone helpers:** one emphasized active task, collapsible project/inspector, Estimate + unpriced wording in the topbar (no checkout certainty), minimap auto-collapse on Fit All and auto-show on zoom, resizable Floor Layout ↔ 3D split, draggable separator persisted. Cut list links to printable **cut labels** (one per unit), **tiled letter pages** of the master floor layout (overlapping crops with page/row/column index) and a **phone cut workflow** (per-stock guillotine order + local-only tick checklist). All three are in the export bundle.
- **Remnant/offcut carry:** salvaged journal offcuts are global single-copy physical assets; a measured offcut salvaged after a short cut in project A can be consumed exactly once by a recovery in project B, shows as consumed in A, is refused elsewhere and persists across restart.
- **Unseen bench brief + local simulated provider:** the exact Round 4 rolling-workbench prompt through the real in-app local parser path creates a garage fixture project with the fixed-height hard constraint, circular saw + drill only, closest supported uniform placeholder bay + drawer bank, and 8 visible open unknowns for every unsupported requirement (sloping floor, wall return, mismatched bins, removable insert, hinged wing, drawer-behind-door, height value, biggest-bin removal with car parked = NOT ESTABLISHED). Validation keeps the real `bay.tote-fit` conflict visible; the reply explains borrowed-saw savings honestly without invented prices. A held-back variation (5 bins 20x14x10, fixed 46 in, track saw) updates the constraint/fixture and passes the placeholder bay. Loopback mock-provider tests exercise the real tool loop, malformed args/response, 401 secret masking, round limit, timeout and no silent fallback - labeled **simulated**, not live model performance.
- **Verification:** Vitest **86/86**, acceptance **21/21** (bundle 20 files), probe **20/20 rejected + baseline PASS**, 12 seeded projects audit **0 errors**, browser smokes **53/53 + 41/41 + 49/49 + 26/26** on clean isolated data, live migration/restore private-copy PASS and live restarted with active physical-wall demo. Full evidence, limits and resume notes: `docs/round-4/report.md`, `rule-coverage.md`, `source-register.md`, `fixtures.md`.

## Round 3 additions - prove the build, see every piece, follow the water

- **Fine black outline on every modeled solid:** 3D cut/framed boards have clean black edge lines (with polygon-offset faces so butt joints do not z-fight); plan/elevation/section/cut-map/BOM strokes are dark fine black too.
- **Physical stock truth first:** compatibility (material, actual section/thickness/length, grade, treatment, exposure, species, strength axis) is checked before best-fit optimization for inventory, open purchase bins and first purchases. Larger profiles need explicit `allowResaw` permission and record the transform. One physical sheet/board is consumed once and keeps supplying cuts; unused preallocated copies no longer appear in stock usage/BOM. Corrected shed example: 4x4 skids are now 3 purchased (not “2 stock + 1 buy” from misallocated regular 2x4 × 10 ft); 10d rafter planning count is 56 (14 rafters × 2 ends × 2 provisional nails), clearly not a schedule.
- **Independent fabrication auditor:** every export includes `fabrication-manifest.json` + `floor-layout.svg`. Run `npm run audit:fabrication -- exports/<folder>`: it reads only the packet (manifest, project.json, shopping.csv), reconstructs supply/demand/kerf/placement/unit→solid links, and catches tampered sections, wrong stock IDs, swapped identical siblings, impossible kerf, orphan hardware, missing waterproofing accessories and contradictory counts. All 11 seeded projects pass.
- **Individual piece traceability:** BOM units use `partId#k`; workbench worktop `P017-1` and `P017-2` highlight only their own unit, solid, stock and floor piece (reverse 3D selection zooms to that piece). Ambiguous part↔solid counts are flagged and never guessed.
- **Master Floor Layout:** stage tab beside 3D/Plan showing ONE true-scale top-down drawing of all assigned stock copies—sheets flat, boards in rows, trim, doors, every individual cut piece, remnants/kerf/trim, purchased vs shop stock, unscaled package strip with real box counts/allocations, unused household inventory separate. Fit All, cursor zoom, pan, keyboard, search, filters, minimap, full screen, 3D split, staging-floor multi-batch warning. Download the same scene as SVG, PNG or single-page PDF; server bundle includes `floor-layout.svg`.
- **Layer visibility tree:** searchable grouping by system/assembly/material/location, tri-state group visibility, opacity, isolate, lock, zoom, hide selected/show only/invert/restore/show all/reveal, named views, Alt+Shift shortcuts. Viewing only: hidden solids still count in checks/cost/water/thermal and all exports remain complete.
- **Water, air, insulation & containment:** use-first presets (unconditioned/intermittent/conditioned shed, planter free-draining/retained/self-watering, rain-shedding deck box); layer stacks with R/permeance/coverage/framing fraction; area-weighted parallel-path U/R (not averaged R); dew-point/drying screening with explicit limits; seeded reverse lap, blocked drain, missing corner insulation, discontinuous air layer and closed vent path each produce a specific issue; repairing one leaves the others; physical `Present=false` differs from visual hiding; thicker wall/roof continuous EPS shows R/basket/opening/edge effects; planter modes compare reservoir/wet load/overflow/liner items, clogged overflow/leak-near-wood errors; deck box blocks retained water.
- **New resolved example:** **Intermittently heated workshop shed — water, air & insulation** (same shed converted, seeded defects repaired to rev 2) opens on the Floor Layout with linked 3D split; original examples and accepted shed rev 11 are preserved.
- **GUI:** task-mode bar + All-tools menu, collapsible sidebar/inspector, wrapping grouped result tools, toasts moved to an in-flow strip so they never cover labels/controls, computed buildup section shown by default for the analytical doorway example, phone overlay navigation auto-closes on selection.
- **Verification:** Vitest **70/70** (new `tests/round3.test.ts` 12 tests), acceptance **21/21**, browser smoke **53/53 + 41/41 + 49/49** on clean isolated data, live export audit PASS. Details and honest limits: `docs/round-3/report.md`, `rule-coverage.md`, `source-register.md`, `fixtures.md`.

## Revision 2 additions (recurring garage + shed journeys)

- **Garage rolling workbench journey:** declarative blueprint `garage.rolling-totes` + local-parser prompt flow. A replaceable 1/8 in hardboard wear top over the 1.5 in structural top, clamp-overhang check, owned 4.5 in casters (fixture, $0), one drawer, and a modular tote bay (`T` bay symbols in `bayLayout`; 3 across × 2 high 24×18×15 in lidded totes, 3 in hand-grip pull-out clearance). At the requested ~36 in height the totes do **not** fit (25.375 in clear vs 31.25 in required); the generator reports measured vs required and never shrinks totes. Works at 42–43 in. “Leave the top height alone, use the taller casters I already own, and show what stops fitting.”, “Move the drawer to the other end.”, “Put two copies into my garage, flip one, and let me change just the left one.” + “set the left one height to 42” work in chat. Doorway transport is a separate check; turning space remains unknown.
- **Explicit store straight-cut tradeoff:** `allowSupplierCuts` + `maxSupplierCuts`; outsourced rip parts are listed explicitly, add itemized `supplier-panel-cut` fee lines ($5/cut planning assumption, missing link flagged), keep no-rip hard for field cuts, and allow the 8×10 framed shed to become feasible (2 side-wall rip parts outsourced, $10 fee) while the original 8×8 no-outsourcing option remains top-ranked. “No store cuts” reverts.
- **Portable/frozen shopping checklist & reconciliation:** self-contained offline HTML (no external scripts/CSS, localStorage ticks, ticks JSON export), Freeze shopping revision writes immutable HTML+JSON with revision/fingerprint under `data/shopping-revisions/`, and Purchases → Reconcile ticks JSON applies offline ticks as a new revision without changing design or inventory.
- **Issue focus in 3D:** Validation issue cards with a component offer Focus in 3D (selects the part’s solid, isolates that layer, shows the measured/required/consequence text).
- **Additional tests:** `tests/v2.test.ts` covers the garage journey, store cuts, portable/freeze HTTP, 23/32 vs 3/4 thickness range, pack-size/availability substitution, stale revision rejection and corrupt-file backup recovery. Round 2.2 added 24 tests in `tests/round2.test.ts` and `tests/round22.test.ts`; total suite: 58 tests.

## Round 2.2 additions (stocked interactive workshop + bidirectional fabrication)

- **Palette & drag/drop:** inspector **Palette** tab with ~50 cards (parametric modules, saved assemblies, storage/totes, workshop tools, outlet/obstructions, vehicles, four adjustable human scale figures, reference stock boards/sheets, representative CMU units). Search understands aliases and metric hints (“cinderblock”, “CMU”, “178 cm”); favorites and recent are stored locally. Drag a card onto **Plan view** or the **3D viewport** to place at the pointer (one undoable typed operation), or click **Place**. Reference figures/materials are excluded from purchases and construction collisions; working-space intrusions are warnings.
- **BOM view (bidirectional):** purchased and shop-stock bins show dimensioned cutting layouts with dashed cut edges, kerf, end trim, retained factory edges, removable remnant/waste, sequence and physical status. Labeled units (`P017-1`) and a fabricated-component list link to 3D solids, step, hardware and journal events. Clicking a segment selects/highlights its solids in 3D; clicking a board in 3D highlights its BOM rows. Includes a four-stage Materials → Fabrication → Assembly → Complete timeline and an **Exploded** 3D slider.
- **Operate:** interactive mechanism slider/playback/hold-at-safe drives actual moving solids (drawer box/front/pull, doors, bins, totes, enclosure tray, shed door) and per-pose collision checks with first-contact limiting object, sampled uncertainty and explicit fidelity labels. Mid-swing collisions can be caught even when both endpoints are clear. Manufacturer-specific Blum/TANDEM motion is not claimed.
- **Build log (physical journal):** record cut / cut-short / installed / salvaged offcut / measurement, append compensating corrections, plan cut-short recovery from unconsumed stock/offcuts or minimum extra purchase, guard single-copy offcuts, keep physical history independent of design undo, and export `physical-journal.json`.
- **Buildup + Connections + Compare + Q&A:** see the Round 2 section above; new examples are seeded on first launch or on upgrade without touching existing projects.

## What is in the application

- **Primary acceptance projects:** modular workbench with integrated storage; cedar planter; outdoor deck box/storage bench; bounded-search detached shed for a Tennessee scenario. Additional starters: glue-up table, shelving unit, base/wall cabinets, removable-bin rack, French-cleat tool wall, equipment enclosure, garage layout, empty garage and residential room.
- **Object-driven design:** add existing objects with product links, measured dimensions, position/elevation/rotation, notes and front/back/left/right/top required clearances. Modules are checked against the objects and their keep-clear zones.
- **Inventory-aware optimization:** shared shop inventory (sheet goods with actual dimensions, dimensional lumber, hardware/supplies) is allocated before buying. Sheet packing uses MaxRects with kerf, actual sheet sizes and orientation/grain constraints; linear cutting uses first-fit-decreasing with kerf, trim allowance and exact-length factory-end handling. Purchases are derived only from engine part/hardware requirements — never from a separate hand-written bill of materials.
- **Moving-component clearance checks:** drawers, hinged doors, lids (hinged back or lift-off), removable bins/containers, casters (swivel envelope and load rating) and required access/work zones are modeled as swept/required envelopes and checked against room boundaries, other modules and existing objects.
- **Reusable assemblies:** any top-level module/group can be saved as a self-contained library snapshot and inserted into another design (e.g. workbench → garage/residential room/inside a shed). Inserted assemblies keep their parts, steps, motions and loads in the target project's checks, cut list and shopping.
- **Structural/ergonomic planning checks:** worktop/shelf/rafter/joist deflection & bending stress; caster, drawer-slide, wall-mount and bearing capacities; tip-over restraint; ergonomic work-height range, reach and seated knee clearance; door clear opening; wall/roof sheathing coverage with actual panel sizing (OSB modeled at 47-7/8 × 95-7/8 in).
- **Shed solver:** bounded enumeration over footprints, wall heights, gable roof and framed/slab floor options. Hard rules (`no sheet rips`, `hard zero sheet cuts`, only-owned-tools, area bounds) reject candidates before ranking. Reports feasible rankings by fewest field sheet cuts, lowest estimated checkout and greatest usable floor area, rejected reasons, and quantified relaxations (nothing relaxed silently). Search bounds are a clearly labeled scenario assumption; optimality is not claimed over continuous sizes.
- **Conversation with honest modes:** a key-free **limited local keyword parser** (no network, no fake model replies) for the shed prompt, resizing, no-rip/sheet-cut rules, loads, dimensions, casters, bay layouts, budget and undo/redo; and a configurable **live OpenAI-compatible provider** path (DeepSeek default) using typed server-side tools. Keys are read from environment variables only, never shown in the browser or logged. Provider errors are explicit — no silent fallback masquerading as AI.
- **One-trip shopping & checklist:** department-grouped store checklist with pack rounding, stock usage, owned/packed/unavailable flags, substitutions that rerun fit/capacity/cost/cut checks, separate tools-owned list, sample-estimate vs verified-product labels, source links, transport and pre-departure warnings.
- **Reports & exports:** Markdown report, printable shopping checklist, CSV cut list, shopping list and cut map, dimensioned plan, four elevations, cutting maps with scale bars, lightweight OBJ, editable project JSON, self-contained revision-stamped bundle folder + ZIP. Open-folder and Print/Save PDF actions.
- **3D inspection:** orbit/pan/zoom/fit/presets, click a board to inspect dimensions/step/purchased-or-stock source/sibling cuts, horizontal & vertical cutaways, transparent layers, clearance overlay, isolate-same-layer, plan view, buy-trace from shopping lines to parts.
- **Revisions & safety rails:** immutable revision snapshots, undo/redo, restore-as-new, fork, locks, optimistic base-revision checks for operations, revision diff (geometry/cost/cuts/tools/checks/constraints), atomic typed operations, loopback binding + same-origin mutation check, corrupt-data backup recovery, readable JSON data file with backups.

## Architecture at a glance

```
src/engine/            Pure deterministic TypeScript engine (shared by UI, server, CLI, tests)
  types.ts             Versioned domain model, units convention (inches/lb/deg/USD)
  units.ts             Exact unit conversion, fraction parsing/formatting, slope
  geometry.ts          Yaw/XYZ transforms, AABBs, OBB SAT collisions, bounds checks
  catalog.ts           Materials, sheet/linear specs, sample purchase catalog, tools, presets
  components/          General component generators + shared bay-insert primitive
  evaluate.ts          Component/assembly tree → world solids, parts, motions, models, steps
  clearances.ts        Static collisions, space bounds, existing-object zones, motion envelopes
  validators.ts        Structural, ergonomic, safety, door, panel-coverage checks; cut exceptions
  inventory.ts         Sheet MaxRects / linear FFD stock allocation, purchases, independent audit
  shedSearch.ts        Bounded candidate enumeration, hard-rule filtering, ranking, relaxations
  operations.ts        Typed validated operations (single write path for UI/CLI/provider)
  templates.ts         Declarative blueprints + categories
  library.ts           Reusable assembly snapshot/instantiate
  analyzeCore.ts/analyze.ts  Orchestration, independent statuses, deliverables
  localParser.ts       Limited key-free instruction parser
  diff.ts              Revision comparator
  reports.ts/drawings.ts  Markdown/CSV/HTML/SVG/OBJ outputs
  knowledge.ts         Consulted official/retail sources and limits
src/server/            Express API, file-backed Store, provider client, chat orchestration, exports
src/web/               React UI, Three.js viewport, inspector, results dock, conversation, pages
src/cli/               Terminal/agent interface over the same operations
tests/                 Vitest engine + acceptance + API/security tests
scripts/               Launcher/setup PowerShell, UI smoke, acceptance evidence run
docs/                  Screenshots, evidence, integrations, qualification
```

**Adding a project family** normally means adding declarative category/blueprint knowledge in `templates.ts`, component generator(s) in `components/` (using the shared kit/parts/motion/model primitives), and—only if new physics/coverage rules are needed—new validation rules. There is no per-category UI, store, allocator, clearance engine or hardcoded designer.

## Commands

| Command | Purpose |
|---|---|
| `npm start` | Run the loopback server at `http://127.0.0.1:8787` (auto-selects next free port if occupied) |
| `npm run build` | Type-check and build the frontend into `dist/web` |
| `npm test` | Run all Vitest engine, acceptance, API/security and revision-2 journey tests (34 tests) |
| `npm run acceptance` | Run tests and emit a fresh acceptance evidence report + example export bundle |
| `node scripts/smoke-ui.mjs` (or `npm run smoke`) | Browser UI qualification via Playwright-core (uses local Chromium; 53 checks on clean seeded data) |
| `node scripts/smoke-round22.mjs` | Round 2.2 browser qualification (palette/drop/figures, Operate, BOM view, Build log, Connections, Compare preview, Build-up; 41 checks) |
| `npm run bw -- <command>` | Local CLI/agent interface — run `npm run bw -- help` |
| `npm run setup` | Repair/setup PowerShell script (npm ci, build, tests, start) |

## Data, projects and backups

- Editable workspace state: `data/buildworks.json` (versioned, human-readable JSON) with `data/buildworks.backup.json` automatically kept before each save. A corrupt file is preserved as `buildworks.json.corrupt-<timestamp>`, then the backup is tried before reseeding.
- Exports: `exports/<safe-project-name>-r<rev>-<timestamp>/` plus a `.zip`. Exported `project.json` round-trips the project and analysis digest.
- No secrets are stored in the project. Provider keys are environment variables only (`DEEPSEEK_API_KEY`, `BUILDWORKS_API_KEY` or `OPENAI_API_KEY`).

## Important limitations (read `REMAINING-WORK.md` and the report limitations)

- **Not construction-ready.** Implemented checks cover selected gravity-planning load paths with conservative idealized assumptions. Wind uplift, continuous load path/connectors, site-specific snow/wind/seismic/soil/drainage/frost, full exterior envelope, and sealed engineering review are not implemented/approved.
- **Shed solver:** gable roofs only; slabs are conceptual. Single-slope roofs, decks, ICF structures and houses are roadmap items, not implemented.
- **Live retailer data:** no live Lowe's stock/price lookup is used. Sample prices are estimates; catalog entries with verified product identity explicitly carry unknown price/availability until you update them.
- **Sheet cutting maps** show non-overlapping, kerf-aware placements in placement order. Verify each cut can be made from a factory edge before removing offcuts; the map is not a certified guillotine cut sequence. Cut-off inventory is not added back automatically.
- **Live AI path** was implemented and error-path tested, but no live paid model call was made in the final test run because no API key was configured. The key-free local parser is the tested default path.
- **Reusable assemblies** are snapshots embedded on insertion; updating a library item does not auto-update previously inserted snapshots.

## License

MIT — see `LICENSE`. Third-party libraries retain their own licenses (see `docs/INTEGRATIONS.md`).
