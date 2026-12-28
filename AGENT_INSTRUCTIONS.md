# BuildWorks agent interface

You can drive BuildWorks entirely from a terminal or HTTP without an AI key. All entry points share the same validated engine, operations, analysis, revisions and exporters.

## CLI

Run from the project root:

```
npm run bw -- <command> [options]
```

Add **`--json`** to any command for machine-readable output. Use `--data-dir <dir>` to sandbox state in a separate folder (strongly recommended for experiments/tests). `--full` on `show` includes the complete analysis. `npm run bw -- help` prints the command reference.

Common flow:

```
npm run bw -- projects --json
npm run bw -- show active --json
npm run bw -- validate active --json
npm run bw -- chat active "Make it two feet longer, retain the no-rip rule and show only what changed." --local --json
npm run bw -- candidates active --json
npm run bw -- apply active --ops '[{"op":"setLoads","patch":{"topLoadLb":400}}]' --json
npm run bw -- undo active --json
npm run bw -- revisions active --json
npm run bw -- export active --dir exports --json
```

Important: `validate` exits with code **1** when any red error exists (the JSON/text output is still printed). `chat --local` forces the deterministic key-free parser even if an API key is configured; without `--local`, the configured provider is used when a key is present and enabled, and provider failures are reported honestly.

### Commands

| Command | Notes |
|---|---|
| `projects` / `blueprints` | List projects (active marked `*`) or declarative blueprints/categories |
| `show [projectId\|active]` | Project + compact analysis (`--full` for complete analysis) |
| `create --blueprint <id> [--name]` | Create a project from a blueprint, rev 1 |
| `apply <id> --ops '<json>' \| --ops-file <file>` | Atomically apply typed operations; creates next revision with analysis |
| `chat <id\|active> "<message>" [--local]` | Same conversation pipeline as UI; `--json` returns project/analysis digest + assistant message |
| `validate <id>` | Full analysis; exits 1 if red errors |
| `candidates <id>` | Shed bounded search result (feasible candidates, relaxations) |
| `undo <id>` / `redo <id>` | Revision stack |
| `revisions <id>` / `restore <id> --rev <id\|number>` / `fork <id> [--rev] [--name]` | History, restore-as-new, fork |
| `constraint <id> --key <k> --value <v>` | Shorthand for `setConstraintByKey` (`noRips`, `sheetCutPolicy`, `requireOwnedTools`) |
| `export <id> [--dir <exportsDir>]` | Revision-stamped folder + ZIP (project.json, analysis.json, report.md, checklist, CSVs, drawings HTML/SVG, OBJ, README) |
| `render <id> --out <dir>` | plan.svg, cut-maps.svg, drawings.html |
| `inventory` / `apply-inventory <id>` | Show stock / deduct consumed stock & hardware (only if zero errors) |
| `catalog [--query]` | Search sample/verified/edited purchase catalog |
| `library list` / `library add <id> --nodes <id1,id2> --name <name>` | Save/list reusable assembly snapshots |
| `provider` | Provider status only; never prints key values |

## HTTP API (running server, loopback only)

Base: `http://127.0.0.1:8787` (server may pick the next free port; health file/launcher checks). Browser cross-origin mutations are rejected; send JSON and, from a browser page, same-origin only.

- `GET /api/health`, `GET /api/state` (provider field is status, never a key), `GET /api/agent/instructions` (this file)
- `POST /api/projects` `{blueprintId, name?}` → create from blueprint
- `POST /api/projects/:id/activate`, `DELETE /api/projects/:id`
- `PUT /api/projects/:id` `{project}` (direct save; blocked while locked)
- `POST /api/projects/:id/operations` `{operations:[...], label?, baseRevision?}` → `{project, revision, analysis, changes, added, diff}`. Optimistic base-revision conflict returns 400; nothing partially saved.
- `GET /api/projects/:id/analysis` → full `Analysis`
- `POST /api/projects/:id/chat` `{message}` → `{projectId, project?, analysis?, userMessage, assistantMessage, showOnlyChanged, changed, mode}`
- `POST /api/projects/:id/undo`, `/redo`; `GET /api/projects/:id/revisions`; `POST /api/projects/:id/revisions/:rev/restore`; `POST /api/projects/:id/fork` `{revisionId?, name?}`
- `POST /api/projects/:id/library` `{nodeIds:[...], name, description?, tags?}` → reusable snapshot
- `PUT /api/inventory` `{inventory:[...]}`; `POST /api/projects/:id/apply-inventory`
- `POST /api/catalog` `{item}`; `POST /api/catalog/import` `{items:[...]}`; `DELETE /api/catalog/:itemKey`
- `GET /api/projects/:id/report.md`, `/checklist.md`, `/cutlist.csv`, `/shopping.csv`, `/cutmap.csv`, `/drawings`, `/print`, `/plan.svg`, `/cutmaps.svg`
- `POST /api/projects/:id/export` → bundle folder + ZIP; `GET /api/exports`; `GET /api/exports/:zip`; `POST /api/exports/:folder/open` (opens Explorer on Windows)
- `GET/PUT /api/provider`; `POST /api/provider/test`

Errors are JSON `{error, operationIndex?, operation?}` with appropriate 4xx/5xx.

## Typed operations (`src/engine/operations.ts`)

An operation batch is validated and applied atomically to a deep clone; a single invalid operation rejects the batch. Unknown keys/fields are rejected.

| op | Shape | Notes |
|---|---|---|
| `rename` / `setNotes` | `{op, name}` / `{op, notes}` | Project metadata |
| `setSpace` / `setErgonomics` / `setLoads` / `setPreferences` / `setSite` | `{op, patch:{...}}` | Validated ranges; no negatives for lengths/loads |
| `setTools` | `{op, owned:[toolIds], notes?}` | Tool ids from `TOOL_CATALOG`; `{op:'setTools'}` resets to typical shop tools |
| `setShedConstraints` | `{op, patch:{noRips?, sheetCutPolicy?, requireOwnedTools?, minFloorAreaSqFt?, maxFloorAreaSqFt?, ...}}` | Solver/search bounds & hard rules |
| `setLocked` | `{op, locked}` | Only operation allowed while locked |
| `setNodeParam` | `{op, nodeId, key, value}` | Validated against component field schema; e.g. workbench `width`, `height`, `bayLayout`, `casterType`, `worktopLayers` |
| `setNodePlacement` | `{op, nodeId, patch:{x?,y?,z?,rotY?}}` | X/Z are footprint centre from room back-left; front faces -Z at rotY=0 |
| `renameNode`, `removeNode`, `duplicateNode` | `{op, nodeId, ...}` | Duplicate supports `dx,dz`; second shed blocked |
| `addComponent` | `{op, type, name?, params?, placement?}` | Types listed by `npm run bw -- blueprints`/component registry (e.g. `workbench.modular`, `cabinet.modular`, `shelving.unit`, `planter.box`, `deckbox.outdoor`, `shed.gable`, `table.simple`, `enclosure.electronics`, `toolwall.cleat`) |
| `insertAssemblyById` | `{op, libraryItemId, x?, z?, y?, rotY?, name?}` | Inserts a library snapshot as an embedded assembly node with fresh ids |
| `insertAssembly` | `{op, libraryItem, x?, z?, y?, rotY?}` | Same, client-supplied snapshot |
| `addExistingObject` | `{op, preset?, object?, x?, z?}` | Preset keys: `tool-chest, water-heater, furnace, bicycle, car, utility-sink, existing-table, generator, lawn-mower`; or full object `{name,category,width,depth,height,x,z,y,rotY,clearance:{front,back,left,right,top},productUrl?,notes?}` |
| `updateExistingObject`, `removeExistingObject` | `{op, objectId, patch}` | Updates rerun collisions/keep-clear checks |
| `addConstraint`, `updateConstraint`, `removeConstraint` | see types | Preserved constraint chips (record); operative rules are typed fields |
| `updateAssumption`, `updateUnknown`, `removeUnknown` | `{op, id, patch}` | Unknown supports `resolved:true` + `resolution` |
| `setStepComplete` | `{op, stepId, complete}` | Assembly progress persistence |
| `setShoppingState` | `{op, itemKey, patch:{owned?,packed?,unavailable?,substituted?,note?}}` | Checklist persistence keyed by requestedKey |
| `substituteCatalogItem` | `{op, requestedKey, substituteKey\|null}` | Recomputes price, package and capacity/fit checks; substitution shown on line |
| `applyShedCandidate` | `{op, params}` | Apply candidate params from solver to the shed node and reposition inside available space |
| `adjustShedSize` | `{op, deltaWidth?, deltaDepth?, deltaWallHeight?}` | Resizes shed node; constraints (e.g. noRips) retained |
| `acceptRelaxation` | `{op, key, value?, label}` | Explicit labeled relaxation: `sheet-cut-policy`, `no-rips`, `owned-tools`, `min-area`; never called automatically |
| `setConstraintByKey` | `{op, key, value}` | Quick toggles: `noRips`, `sheetCutPolicy` (`allow|prefer-zero|hard-zero`), `requireOwnedTools` |

## Recommended agent loop

1. `show active --json` → project state, constraints, unknowns, statuses, top issues, solver candidates.
2. Decide a minimal typed operation batch preserving hard constraints; send `apply ... --json`.
3. Read response analysis: errors/warnings, statuses, cut exceptions, totals, inventory, shed search. If infeasible, report the exact violation and quantified relaxations; **wait for explicit user acceptance** before calling `acceptRelaxation`.
4. `export` and inspect the bundle (report.md, cutlist.csv, shopping.csv, cut-map.csv, drawings.html). Do not hand-edit BOM numbers.

## Invariants the tests enforce

- Linear fixture: two 96 rails + six 33 crosspieces from two 96 and two 120 boards, kerf 1/8, trim 0 → exact rails have no extra cut (100% yield), each 120 board leaves 20 5/8 in; two 48s do not fit one 96 with positive kerf.
- 92-5/8 stud + three 1-1/2 plates = 97-1/8: an assumed 96 in cover is flagged.
- 8 ft horizontal at 3:12 = 98.9546 in slope before overhangs.
- OSB actual size 47.875 × 95.875; panel coverage/filler rips flagged; workbench-in-shed only feasible when global sheet-rip rule is explicitly relaxed.
- Shed prompt: 8×8 framed feasible with 0 rips and 10 field-cut sheet parts; no zero-sheet-cut candidate exists in bounds; hard zero sheet cuts → infeasible with quantified relaxation; accept relaxation → feasible + no-ripping retained.
- Every cut unit placed exactly once (or flagged unmakeable), no overlapping sheet placements, purchase pack rounding consistent.


## Round 2 / 2.2 agent additions

- **New typed operations (via `/api/projects/:id/operations`, CLI apply/chat, provider apply_operations):** `setBuildUpOpening`, `setBuildUpLocks`, `setBuildUpLayer`, `setBuildUpLayerThickness`, `setBuildUpExterior`, `setConnectionIntent`, `addConnectionIntent`, `removeConnectionIntent`, `setMaterialOverride`, `removeMaterialOverride`, `reconcileShoppingTicks`. Existing palette placement uses `addExistingObject` with preset keys from `EXISTING_OBJECT_PRESETS` (e.g., `person-70`, `tote-27gal`, `stock-2x4-96-flat`, `cmu-8x8x16`), `addComponent`, `insertAssemblyById`.
- **New HTTP endpoints:** `POST /api/projects/:id/preview` → `{token}`; `POST .../preview/:token/commit`; `DELETE .../preview/:token`; `GET .../alternatives`; `POST .../ask` (`question`, optional `selectedPartId`/`selectedSolidId`/`purchaseKey`); `GET .../physical`; `POST .../journal` (events, idempotent `sourceId`); `GET/POST .../journal/recovery/:shortEventId`; `POST .../shopping/reconcile` (content idempotent). Preview tokens are in-memory; commit checks base revision.
- **New engine modules:** `src/engine/connections.ts`, `buildUp.ts`, `physical.ts`, `alternatives.ts`, `qa.ts`, `sections.ts`, `mechanisms.ts`, `bomView.ts`. All UI/server/export features derive from these and `analyzeCore.ts`; do not create parallel BOM/checking logic.
- **New tests:** `tests/round2.test.ts` (connections, buildup, journal, sections/collisions, shed omissions, Q&A/preview API) and `tests/round22.test.ts` (palette/presets/roles, mechanism poses/mid-swing, BOM/timeline). Run full `npm test` (58 tests).
- **Browser qualification:** `node scripts/smoke-ui.mjs <base>` (53 checks), `node scripts/smoke-round22.mjs <base>` (41 checks). The Round 2.2 script assumes seeded projects exist and should run after the classic smoke on clean data for final evidence.
- **Safety:** Connection and mechanism checks are scope-limited; never upgrade unresolved/unsupported to pass. Do not call illustrative fixed-pivot/linear motion “manufacturer verified.” CMU presets are reference objects, not wall takeoff. Keep live data separate from automation (`PORT=8799`, `BUILDWORKS_DATA_DIR`, `BUILDWORKS_EXPORTS_DIR`).


## Round 3 agent additions

- **New typed operations:** `applyEnvelopePreset` (`preset`: shed-unconditioned | shed-intermittent-workshop | shed-conditioned-workshop | planter-free-draining | planter-water-retaining | planter-self-watering | deck-box-weather), `setEnvelope`, `updateEnvelopeLayer`, `addEnvelopeLayer`, `removeEnvelopeLayer`, `setEnvelopeDefect`, `setPlanterWater`, `setContinuousInsulation`, `removeEnvelope`. Layer `present:false` is a physical removal; layer-tree visibility is never sent to the engine.
- **New endpoints/files:** exports include `fabrication-manifest.json` and `floor-layout.svg`; audit CLI `scripts/audit-fabrication.ts` (`npm run audit:fabrication -- <folder>`). New engine modules `stockCompatibility.ts`, `unitMapping.ts`, `fabricationManifest.ts`, `floorLayout.ts`, `layers.ts`, `envelope.ts`; new UI `src/web/Round3Panels.tsx`.
- **Stock allocation rule:** compatibility (material, actual section/thickness/length/fit, grade/treatment/exposure/species/strength axis) is checked before scoring for inventory, purchase bins and first purchases. Unknown required properties block allocation. Larger profiles require explicit `allowResaw` (tool, kerf) and record `bin.resaw`. One inventory copy is consumed once when its bin first opens; never decrement per cut/placement; never pre-bill unused bins.
- **Traceability rule:** BOM/segment ids are the allocator/journal unit ids (`partId#k`); use `buildPartUnitMappings`/`solidsForUnit`. If unit count ≠ modeled solid count the mapping is `ambiguous` — never guess one-to-one.
- **Auditor rule:** `src/audit/fabricationAudit.ts` must stay independent of allocation helpers and never repair/mutate the manifest. Every new generator item/hardware must either be referenced by a real step or by an explicit synthetic step (extras/envelope) so all seeded projects audit PASS. Run the audit-all loop before handback.
- **Water/thermal honesty:** never present screening as simulation, condensation immunity, watertightness, code compliance or structural adequacy. Keep site grade/discharge, product permeance/fire data and local code unresolved. New envelope catalog items are sample estimates.
- **Tests/browser:** `npm test` now 70 tests (round3 adds 12); browser sequence on clean isolated data is `smoke-ui.mjs` (53) → `smoke-round22.mjs` (41) → `smoke-round3.mjs` (49). Use port 8799 + `%TEMP%\bw-r3-test`; never point browser suites at live 8787.
- **Floor Layout:** one true-scale picture; never scale measured stock to fit or turn it into a gallery. Exports must show the same scene. Unscaled package strip must remain clearly marked and excluded from staging area.
- **Keep launchers ASCII-only and unchanged.** Live handback uses `scripts/start.ps1 -NoBrowser`; current live example is the resolved workshop rev 2 with Floor Layout + 3D split.

## Round 4 agent additions

- **New typed operations:** `setEnvelopePhysical { patch: Partial<EnvelopePhysicalModel> }` (walls, openings, insulationPieces, drainageObstructions, airBarrierPenetrations, laps, eavePassages) and `addUnknown { unknown: { key, label, whyItMatters, resolution, resolved? } }`. Scenario defect flags remain test-only; never use `setEnvelopeDefect` to fake findings where geometry exists.
- **New endpoints:** `GET /api/projects/:id/audit` (independent packet audit of live committed revision), `POST /api/projects/:id/audit/correct-preview` (body `{ code, unitId?, affected? }` -> `{ supported, operations?, label?, summary?, message }`; never mutates), `GET /api/projects/:id/labels` (printable cut labels), `GET /api/projects/:id/floor-layout/tiled` (overlapping letter tiles), `GET /api/projects/:id/cut-workflow` (phone page with local-only ticks). Export bundles now include `cut-labels.html`, `floor-layout-tiled.html`, `cut-workflow.html` plus v2 `fabrication-manifest.json` with `sheetCutPlans` and `qualificationSummary`.
- **Auditor rule (v2):** frozen v1 packets must still verify; unknown manifest versions return only `PACKET_VERSION_UNSUPPORTED`. The auditor file `src/audit/fabricationAudit.ts` must stay runnable under plain `node` (no runtime imports; type-only imports are erased) and must never repair/mutate. New checks include stock capacity/identity/usage, cut order, installation graph/unit coverage, spatial bounds/contact graph, project-derived obligations, shopping.csv fingerprint, material qualification, and sheetCutPlans replay. Keep all 20 read-only probe mutations rejected and the clean baseline 0/0.
- **Qualification rule:** derive from explicit fields + material/name encoding + member/use; each requirement records basis and blocking; never invent properties; nonstructural parts are `not-required`; missing non-blocking evidence is a warning (`QUALIFICATION_EVIDENCE_MISSING`) and blocking evidence is an error; a dimensionally correct ineligible stock is `MATERIAL_QUALIFICATION_FAILED` (enforced in allocator before scoring).
- **Physical cutting rule:** `sheetCutPlans` is derived separately from allocator `cutOrder`; when a placement is interlocked and a same-stock guillotine arrangement exists it is adopted and labelled re-arranged; otherwise report `CUT_SEQUENCE_NOT_GUILLOTINE` with blocking IDs. Never silently pass a packed-but-uncuttable sheet.
- **Offcut carry:** salvaged journal offcuts are global single-copy assets (`originProjectId`); a recovery event in another project consumes the `assetId` once globally; pass `store.state.journal` as `otherEvents` to `buildPhysicalLedger`/`planShortCutRecovery` (server `ledgerFor` does this). Never allow second consumption; consumption must survive restart.
- **Unseen brief honesty:** local parser path is labelled limited keyword parser; never present it as live LLM performance. Unsupported rolling-bench features stay open unknowns and analysis conflicts (`bay.tote-fit` etc.) stay visible. Mock provider tests in `tests/round4.test.ts` are LOCAL SIMULATED only; keep error/no-silent-fallback behaviour.
- **Tests/browser:** `npm test` now 86 tests (round4 adds 16). Clean-data browser sequence: `smoke-ui.mjs` (53) -> `smoke-round22.mjs` (41) -> `smoke-round3.mjs` (49), plus `smoke-round4.mjs` (26) on a fresh data dir; use port 8799 + `%TEMP%\opencode\bw-r4-test`; never point automation at live 8787. Do not push/merge `round-4` without explicit permission.
- **Live handback:** live backup `docs/round-2/backups/buildworks-before-live-r4.json` is ignored/private; live is PID in `data/server.pid` on 8787 with active project physical-wall demo rev 2 and rev 1 diagnosed snapshot preserved.


## Round 5 agent additions

- **Authoritative roof model:** `src/engine/roofGeometry.ts` owns all roof datums/profiles/cuts/joint checks; `Analysis.roof` is attached in `analyzeCore.ts`; roof/gable/trimmed side-wall solids are `shape: 'prism'` with a relative `profile` extruded through local Z. Never re-derive roof shapes in UI/export code; update the model and let 3D, clearances, sections, drawings, cut list, manifest, OBJ and auditor follow.
- **Assembly honesty:** only `roofAssembly = 'ridge-board'` is verified. Other methods must report `roof.assembly-unsupported` / `ROOF_ASSEMBLY_UNSUPPORTED`; never silently emulate them. Birdsmouth is derived only when `rafterSeat = 'birdsmouth'`; missing ridge face/bearing must warn/error, never silently resize a member.
- **No roof exemptions:** do not reintroduce roof-specific suppression in `clearances.ts`. Overlap is exact 2D polygon intersection × Z; roof interface overlap must stay 0 sq in.
- **Pitch UI rule:** slider/keys call **preview only**; release/Enter calls the separate **commit** path (fresh preview + typed `setNodeParam` batch). Never commit mid-drag; keep selection/camera; preserve the last accepted geometry if a preview fails. Use `data-roof-preview`, `data-roof-status`, `data-pitch-slider`, `data-pitch-exact`, `data-roof-view` hooks for tests.
- **Auditor rule (roof evidence):** `fabricationAudit.ts` must stay plain-Node runnable and independent of generator replay helpers. Manifest version stays `2` with optional `roofEvidence`; v1 packets unchanged; v2 roof packets without roof evidence warn (`ROOF_JOINT_EVIDENCE_MISSING`). Keep the frozen v1 baseline PASS 0/0, Round 4 probe 20/20 rejections and the Round 5 tamper matrix (square-end replacement, wrong pitch, reversed handedness, wrong long point, over-deep notch, phantom bearing, shifted ridge, hidden clipping, insufficient blank, stale plan, omitted machining).
- **Fixtures/evidence:** regenerate owner fixtures with `npx tsx scripts/build-roof-fixture.ts <out>` (same script runs in a Round 4 worktree; normalized geometry hashes must match `docs/round-5/fixtures.md`); render images with `node scripts/render-roof-evidence.mjs` from the actual analysis solids, never hand-built meshes. Benchmark with `npx tsx scripts/roof-geometry-benchmark.ts`; `three-bvh-csg` stays devDependency-only.
- **Provider credential rule:** stored keys are Windows DPAPI (CurrentUser) in ignored runtime data (`data/provider-credential.dpapi`), backend-only; never echo, log, return to the browser, store in workspace/project/exports or include in ZIPs. Env vars (`DEEPSEEK_API_KEY`, `BUILDWORKS_API_KEY`, `OPENAI_API_KEY`) take precedence. Non-Windows stored path throws explicitly. Never claim live AI without a real key.
- **Build stamp:** set `BUILDWORKS_BUILD_LABEL` and `BUILDWORKS_COMMIT` when launching a candidate/instance; they appear in `/api/health`, `/api/state` and topbar `[data-build-stamp]`. Never reuse live port/data for automated smokes.
- **Tests/browser:** `npm test` now 97 tests (round5 adds 11). Fresh-isolated-data Round 5 sequence: reset `%TEMP%\opencode\bw-r5-test`, start on port 8799 with the env label/commit, run `node scripts/smoke-round5.mjs http://127.0.0.1:8799` (22 checks) then the regression smokes (`smoke-ui` 53, `smoke-round22` 41, `smoke-round3` 49, `smoke-round4` 26). Old smokes mutate data/screenshots afterwards; run `smoke-round5` first on truly fresh data.
- **Running indicator / launchers:** `scripts\start.ps1` and `scripts\stop.ps1` manage `scripts\indicator.ps1` (always-visible WinForms status window in the taskbar + tray icon, showing URL/PID/uptime with Open / Hide to tray / Stop; closing it stops the server; it auto-closes after two failed health checks; registry PID files live in ignored `data\indicators\<port>.pid`). Start/stop scripts must stay ASCII-only for Windows PowerShell 5.1. `Find-BuildWorks` probes only actually listening ports (closed-port probes cost ~1 s each in PS 5.1); indicator launch uses WMI `Win32_Process.Create` so callers are not held open by inherited handles. Never leave a BuildWorks server running without its indicator; `stop.ps1` stops 8787–8805 plus any registered indicator ports and removes indicator processes.
- **Handback:** only candidate on 8788 is left running, with isolated migrated data `data/round-5-candidate/` (13 projects, roof demo active, deep link `/?mode=roof&roof=peel-roof`) and the visible status window/tray indicator; Round 4 comparison on 8899 is stopped/not left running (launchable on demand from the `round-4` worktree); original live `data/buildworks.json` untouched. Do not push/merge `round-5` without explicit permission; private review ZIP stays local/ignored.


## Round 6 agent additions

- **Composed primitives:** `composed.assembly` is built/edited only via `addComposedPrimitive`, `updateComposedPrimitive`, `removeComposedPrimitive`, `reorderComposedPrimitive` (validated fields/dims/attachments/cycles/motions). Boards/panels map to real stock parts via Builder; bought items require catalog itemKey; references are non-purchased. Empty project creation: CLI `create --empty`, API `POST /api/projects {empty:true,name}`. Seeded Round 6 examples (`src/engine/round6Examples.ts`) are saved results, not templates.
- **Composed analysis:** `composedAnalysis.ts` runs automatically in analyzeCore for composed nodes: motions (sampled + bisection, including fixed moving-vs-moving SAT in `mechanisms.ts`), door-first sequenced access, intermediate simultaneous interference warning, tote/bin fit & extraction vs obstacles, fixed height, slope/leveling, planning-reference hardware warning, motion hardware presence, two drill profiles + installation order. Keep errors separate from honest warnings/unknowns; never claim manufacturer verification or live AI.
- **Roof Round 6:** `roofDeckDepthFor` open-seam span; `RoofModel.deck/readiness`; deck deviation/seam warnings + holds (do not make inset a code error); ridge 3 in = two separate linear parts/solids/units and audit `ROOF_RIDGE_CONNECTION_UNRESOLVED`; 2/2.5 placeholder no partIds/part/purchase; manifest `roofEvidence.ridgeSolids/panels/seams/installedCheck`; auditor `ROOF_PLY_*`, `ROOF_PANEL_*`, installed contact checks; live `verifyInstalledRoofContact`. Keep old v2 packets without panel/ridgeSolids working (fallback).
- **Cross-sheet guillotine:** `reallocateBlockedSheets` in cutSequence moves one placement to compatible sheet copy and re-packs/verifies both; records `cutPlan.crossSheet`; keep same unit/purchase counts unless a sheet is actually empty (not removed).
- **Tests:** `npm test` now 114 tests (round6 11 + round6-composed 6). Patch kit scripts check.mjs/sweep.mjs run separately. Candidate 8789 isolated data `data/round-6-candidate`; Round 5 main remains 8788. Do not push/merge `round-6` without explicit permission.
