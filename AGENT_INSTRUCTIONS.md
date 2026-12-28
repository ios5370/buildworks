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


## Current state — Round 8 / canonical repository

- **Canonical folder:** `C:\Users\Owner\Desktop\Projects\BuildWorks` is the single repository/build/runtime folder. Future rounds use in-place branches here, never sibling Desktop worktrees or copies elsewhere on the Desktop. Read `AGENTS.md`, `STATUS.md`, `REMAINING-WORK.md`, `docs/TIMELINE.md`, `ROUND-9-ROADMAP.md` and `docs/QUALIFICATION.md` first.
- **Current candidate:** http://127.0.0.1:8791, label `Round 8 candidate`, stamped with actual HEAD commit, isolated data `data/round-8-candidate/`, exports `exports/round-8-candidate/`. Original live `data/buildworks.json` and live exports are preserved; never reset or aim tests at them.
- **API/engine features now present:** durable atomic workspace saves and exclusive owner/write locks; fail-closed schema/backup recovery; `POST /api/projects/:id/chat` with durable `requestId` receipts and noncommitting what-if previews (`preview.token` → `POST .../preview/:token/commit` or `DELETE .../preview/:token`); provider origin/DPAPI protections; portable checklist freeze/reconcile (`shopping/freeze`, `shopping/reconcile`) and one-time stock deduction (`apply-inventory`); physical journal single-copy/offcut validation; `src/audit/composedAudit.ts` composed-source replay; guided brief UI (`DesignGuide.tsx`) over the same authoritative engine; roof/window/deck/CMU/ICF scoped planning checks and explicit readiness holds. Inspect `src/engine/operations.ts`, `src/server/index.ts`, `src/server/chat.ts` and `tests/round8-*.test.ts` for exact contracts.
- **Fixtures:** current reusable fixture inputs live under `tests/fixtures/` (including moved Round 6 composed-primitive/catalog fixtures). Historical round docs are summarized in `docs/TIMELINE.md`; do not recreate `docs/round-2…7` trees.
- **Verification (canonical Windows build):** `npm ci`, `npm run build`, `npm test` (**244/244**, 30 files), `npm run acceptance` (**21/21**), browser suites on fresh isolated data/listening server: `smoke-ui.mjs` 55, `smoke-round22.mjs` 41, `smoke-round3.mjs` 49, `smoke-round4.mjs` 26, `smoke-round5.mjs` 22, `smoke-round8-guide.mjs` 27; server/qualification compact evidence in `docs/round-8/qualification/evidence/`.
- **Safety contract:** preserve hard constraints, provenance and explicit holds. Zero modeled/packet errors are bounded reconciliation only; never claim construction/fabrication/shopping release, hosted-AI reliability without an authorized live key, or physical/manufacturer/code approval. Never leak provider keys or crash on malicious/oversized/redirected provider responses; provider errors must not silently fall back to the local parser.
