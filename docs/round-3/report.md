# BuildWorks Round 3 report — Prove the build, see every piece, follow the water

Date: 2026-12-27 · Repository: https://github.com/ios5370/buildworks · Local branch: `round-3` (committed locally; not merged/pushed per the assignment's no-pushing rule) · Starting commit `af81695`.
Status labels used below: **observed** (seen in a run/file), **calculated** (deterministic engine output), **simulated** (preview/what-if), **unverified**, **out of scope**.

## 1. What is running now

- Live local app: `http://127.0.0.1:8787`, PID in `data/server.pid` (74892 at handback), loopback only.
- Active project: **Intermittently heated workshop shed — water, air & insulation**, revision 2. The five seeded envelope defects were repaired as an explicit new revision: **0 errors, 14 warnings, 10 passes**, estimated checkout **$3,185.70** (27 lines, sample/estimated prices).
- Opening the project in a fresh browser shows the **Floor Layout** (one true-scale master SVG of all assigned materials) with the **linked 3D view side by side** and the inspector collapsed for canvas space. The one-picture floor overview, 3D toggle, layer drawer, Water & Heat tab, Build-up detail and all earlier projects remain accessible.
- Existing projects, accepted Tennessee shed **rev 11**, physical journal 0 events, and inventory are preserved. Migration added exactly one example; a private-copy restore test confirmed 10 → 11 projects with the shed still at rev 11.
- Local ignored backup of pre-Round-3 live data: `docs/round-2/backups/buildworks-before-round3.json` and `...before-live-r3.json` (not committed/published).

Why this example is the handback: it demonstrates the complete connected loop on one ordinary shed — the same shed model converted to a workshop, floor layout + linked 3D, individual piece selection, layer peeling (viewing only), water routes and thermal screening, previewing thicker insulation, repairing one defect at a time, and an exported packet that passes the independent fabrication audit.

## 2. What was actually fixed or added

### A. Fine black outline on every modeled solid (user request first)

- Every cut/structural solid in 3D now has its own **fine black edge outline** (`EdgesGeometry` threshold 35°, `#0b0f14`), with `polygonOffset` on the shaded faces so abutting boards show a clean seam and do not z-fight. Outlines follow clipping planes, explode/pose transforms, x-ray, opacity and layer visibility; selected unit solids keep their exact outlines. Cylinders/gables get edge outlines at real rims/edges.
- Plan, elevation, cut-map and section SVG strokes were darkened to fine black (`#111111`) and the BOM cutting layouts now use `#111111` for unselected cut edges (selected stays amber). Existing-object/reference outlines keep their own colors.
- Verified in screenshots `37-workshop-floor-split-3d.png`, `41-worktop-layer-floor-linked.png`, `45-planter-water-modes.png`, `47-buildup-detail-section.png`, and in the 3D DOM (`data-outlined-solids`).

### B. Physical material allocation corrected before cost (highest-priority physical truth)

**Confirmed defects in `af81695` (calculated and now regression-tested):**

1. **Incompatible stock was allocated.** Linear stock bins were ranked by leftover length with no compatibility filter. In the default shed, two **regular lumber 2x4 × 10 ft** inventory boards supplied **treated 4x4 × 96 in skids**; the report then claimed “3 skids = 2 stock + 1 buy”. Treated 4x4 and cedar 2x2 could likewise supply 2x4 studs.
2. **Sheet stock was consumed per placement.** `invRemaining` was decremented by 1 for every piece placed on an inventory sheet and then checked before reuse. One remaining sheet could supply only one piece; a second cut from the same physical sheet was blocked and a new sheet purchased.
3. **Board stock quantity was decremented per cut.** `invRemaining` dropped per cut and was clamped to zero, so unused boards appeared consumed and after-quantities were wrong even when multiple cuts reused one board.
4. **Unused preallocated copies leaked into stock usage / BOM bins.** Every inventory copy was pre-created as a bin and the usage loop counted unused bins. Five boards in inventory produced five BOM bins even when only one was touched.
5. **First purchases were not compatibility-checked.** A resolved purchase bin could be reused later for an incompatible part; catalog-supplied sections/lengths were not verified against the part.
6. **Door trim geometry/part mismatch.** Shed door trims were declared 1×4 (actual 0.75×3.5) but modeled 2.0 in wide; head trim cut length (43.5 in) did not match the modeled 40 in solid. Corrected to 1×2 actual 0.75×1.5 in: jambs 80 in at ±(doorWidth/2 + 0.75), head 39 in spanning both jambs. No clear-opening intrusion.
7. **Workbench drawer bottoms** were cut 19 × 13.255 in while the modeled bottom was 19.25 × 13.005 in. Part now matches the solid exactly (boxOuterW − 2×boxT by boxDepth − 0.25).
8. **Deck box lid end battens** were declared 1×4 cedar but modeled as 0.75×0.75 square sticks at the lid edges. Corrected to true 1×4 battens (3.5 in wide × 0.75 high) between the front/back battens.
9. **Rafter nail count was 42 for 7 bay positions.** There are 14 rafters × 2 ends = **28 rafter ends**; the provisional 2-nails-per-end arithmetic now yields **56 nails**. The 1 lb box quantity stays 1 (≈65 nails/lb planning assumption), and the shop description explicitly labels this **PROVISIONAL / synthetic two-per-end allowance, NOT a manufacturer or code nailing schedule**.
10. **Orphan hardware references** were exposed across generators: planter, deck box, shelving and rolling workbench steps named exterior screws, glue, pocket-hole screws or shelf pins that had no demand line; shed walls named wood glue with no item; workbench frame/top named glue/pocket-hole screws with no item; doorway/connection extras had no installation step. All are now real demand lines or are referenced by explicit synthetic installation steps; *every one of the 11 seeded projects passes the independent audit*.
11. **Auditor-found section mismatches** (above) are now caught automatically by section-vs-solid reconciliation.

**New compatibility gate (`src/engine/stockCompatibility.ts` + `inventory.ts`):**
- Material, actual cross-section and length/sheet fit, actual thickness, grade/rating, treatment, exposure/service, species and strength axis are checked **before** best-fit scoring for inventory bins, open purchase bins, and first purchases.
- Unknown required properties (for example required grade/treatment with stock that does not state one) **block verified allocation** with a reason.
- A larger profile is **never silently resized**. It is accepted only when the part carries explicit `allowResaw` permission (named tool, kerf), and the resulting `resaw` transform (source/target section, kerf, loss, note) is recorded on the stock bin. Excess section is documented as waste/remnant, not silently reusable stock.
- Rejected cheap stock is recorded in `InventoryPlan.allocationRejections` and now printed in `report.md` under “Rejected / skipped stock — compatibility is checked BEFORE best-fit optimization”.

**Corrected allocation vs old claim (default shed fixture, observed/calculated):**

| Item | Old `af81695` | Corrected Round 3 | Why |
|---|---|---|---|
| 4x4 skids (3 total) | 2 from stock + 1 bought | **0 from stock + 3 bought** | 4x4 × 8 ft stock + 0.25 trim + 0.125 kerf = 96.375 in > 96 in; old “stock” was regular 2x4 × 10 ft lumber misallocated as 4x4 |
| Skid purchase line | 1 × 4x4 × 10 ft treated = $25.49 | **3 × $25.49 = $76.47** | +$50.98 subtotal; +$56.08 checkout with 10% contingency, 0% tax fixture |
| Regular 2x4 × 10 ft inventory | 2 copies consumed as skids | **0 consumed; remain available** | material/section mismatch |
| Treated 4x4 × 8 ft inventory | 2 copies claimed used | **2 remain unused** | too short once trim+kerf applied |
| Floor deck panels | 2 from stock | 2 from stock | unchanged |
| Default shed checkout | $1,386.14 (old calculated) | **$1,442.22** | +$56.08 contingency-adjusted; excludes other unrelated changes |
| 10d rafter nails | 42 planned nails (one box) | **56 planned nails (one box), PROVISIONAL** | 14 rafters × 2 ends × 2 nails |
| Workbench / other seeded projects | orphan hardware/inconsistent sections | **all 11 projects audit PASS** | generator fixes above |

Unit tests cover: 96 in 4x4 with only 2x4 × 120 available, reverse size, identical length differing section/grade/treatment/species, compatible purchase bin left open for an incompatible later cut in **both part input orders**, imported remnants, explicit resaw, one sheet/board → multiple pieces = one stock unit, two 48 in pieces rejected from one 96 in board with positive kerf, zero-part scene, unused preallocated copies and shuffled order.

### C. Truly individual piece traceability (P017-1 vs P017-2)

- BOM segments now use the allocator/physical-journal unit id (`partId#k`) directly instead of re-numbering in bin order.
- New `src/engine/unitMapping.ts`: when unit count equals modelled solid count, unit k maps to solid k in stable id order (**deterministic-order**). When counts differ, the mapping is flagged **ambiguous** and never guessed; selecting the unit highlights all related solids only.
- Workbench worktop layers: `P017-1` maps to only `wb-s-top-0`, `P017-2` maps to only `wb-s-top-1`. Browser smoke asserts selected unit ids, `data-selected-unit-solids` (one solid, different for the two layers), selected rows = 1, Floor Layout highlights only the selected piece, 3D split shows the same single solid, and reverse-selecting in 3D highlights that piece, marks its stock outline and zooms to its own board (observed `zoom 130%` in test).
- Selection survives reload/reallocation because it is keyed by unit id; physical journal uses the same ids.

### D. Master Floor Layout — one picture of the whole shop floor

- New pure engine model `src/engine/floorLayout.ts` and interactive `FloorLayoutPanel` beside 3D and Plan in the stage bar and task-mode bar.
- **One true-scale top-down SVG** of all assigned physical stock copies: sheets flat at actual usable dimensions; boards parallel in rows at actual widths; shop stock, purchased stock, trim/narrow stock, doors/large assemblies each in separated labeled zones; every individual cut piece labelled `P###-n` with its stock ID, segment ID and parent part; cut lines dashed red, kerf bands, amber end trim, hatched remnants/offcuts, retained factory-edge cues, dimension arrows. Stock outlines intact.
- Hardware/fasteners/accessories/rolls appear as individual package icons with real pack counts/quantities/allocations in a clearly bordered **NOT TO SCALE** strip (excluded from measured area); stock/owned-covered hardware is in its own unscaled “no buy” group. Unused household inventory is listed separately and never drawn as assigned material.
- Interactive controls: Fit All, cursor-centred wheel zoom (non-passive listener), pan by drag/touch, keyboard `+/-/0/arrows`, search with highlight/dim, filters (purchased measured / shop stock / doors / packages), minimap, full screen, side-by-side 3D toggle, staging-floor width/depth inputs saved per project, and an explicit multi-batch warning when measured materials do not fit. Zoom never changes relative geometry or true scale.
- Selection: piece click → exact cut unit; stock outline click → all descendants of that exact copy; 3D reverse-select → highlights / zooms to its piece/stock. Hover/title carries full parent description and unit id.
- Exports of the **same scene**: server bundle writes `floor-layout.svg`; the UI downloads standalone SVG, high-resolution PNG and a single large-format PDF page (custom minimal JPEG-embedded PDF, no new dependency). Tested file sizes: SVG ≈ 285 KB, PNG ≈ 2.2 MB, PDF ≈ 3.1 MB for the resolved workshop; names include revision `r2`.
- Master example files are in `docs/round-3/examples/workshop-master-floor-layout.{svg,png,pdf}` and `workshop-fabrication-manifest.json`.
- Known limits: for a whole-shed purchase the true-scale footprint is about 49 × 50 ft, so Fit All is an overview (~16–28% in the split layout); detail requires zoom/search/minimap. Workspace card rearrangement is not persisted as a custom arrangement (layout is deterministic). Tiled letter-size printing and individual cut cards are not implemented; big-format single-page PDF is.

### E. Layer visibility tree (viewing tool only)

- New `src/engine/layers.ts` + `LayerTreePanel` (inspector tab and stage drawer): groups by building system, assembly, material or location; expandable rows with tri-state group checkboxes, opacity slider, isolate, lock (locked rows are skipped by hide selected / show only / invert / isolate), zoom-to-row camera request, per-solid rows, scene context (people/vehicles/reference), and analytic envelope rows marked “no solid” (not toggleable).
- Toolbar: Hide selected, Show only, Invert, Restore previous, Show all, Reveal selection, named views (Peel roof finish, Framing only, Save current…), and a search filter. Shortcuts: `Alt+Shift+H/S/I/R/A`; `Escape` steps back overlay → selection → conversation.
- Synchronized across 3D (solid visibility/opacity/outline), Plan SVG (hidden solids/existing objects, opacity, temporary selection reveal) and stage drawer. **Not** applied to the complete export packet (by design), and **not** an analysis input.
- Verified: hiding roof finish changes 3D visible solids 85 → 83 and Plan solids 85 → 64 while errors, warnings, purchase subtotal, grand total and solids remain identical; Show all restores; Peel/Restore previous works; hidden defects remain in Validation.
- Limit: hidden state is stored per project in browser localStorage; camera position/viewport split sizes are not persisted across reloads.

### F. Water management, insulation and containment engine

`src/engine/envelope.ts` + `EnvelopePanel` + typed operations; results are part of `Analysis.issues`, `Analysis.statuses`, report, exports and manifest.

- **Use first:** nothing is insulated/lined automatically. Presets: shed → unconditioned / intermittently heated / conditioned workshop; planter → free-draining / water-retaining / self-watering; deck box → rain-shedding. Assumptions, missing inputs and limits stay visible.
- **Layer stack:** exterior→interior wall/roof and floor stack with thickness, R/in, vapor permeance (or UNKNOWN), role, cavity flag, framing fraction, coverage, source (catalog/field/assumption/research), purchase key/coverage. Each layer has a **Present** checkbox; unticking is a physical removal (changes R, basket, routes, issues), separate from visual layer hiding.
- **Thermal:** area-weighted parallel-path calculation:
  `U = f_frame·U_frame + (1−f_frame)·[coverage·U_clear + (1−coverage)·U_missing]`, `R_whole = 1/U`. Clear-cavity R is reported separately and never presented as whole-assembly R. Wall example with all layers: clear-cavity 16.86, framing path 6.54, whole 13.63 with full coverage (10.63 with seeded missing corner at 74% coverage), U ≈ 0.0734. Roof: clear 24.41, frame 8.30, whole 19.80. Floor: clear 23.59, frame 7.47, whole 18.43. Whole-envelope area-weighted R ≈ 15.33 (not an average of R-values).
- **Dew-point screening:** interior/exterior design temperature, indoor RH, Magnus dew point and condensing-surface temperature; risk likely/possible/unlikely/unknown; repeated explicit statement that it is screening, not condensation/mold immunity. Drying assessment flags low-permeance layers on both sides, unknown permeance, and recognizes a continuous vented roof path only when the vent layer is present and not blocked.
- **Defects and auto-checks:** reverse lap (roof/WRB), blocked wall drain/weeps, blocked weep, missing opening head flashing (explicitly “roof drip edge is not a substitute”), missing/removed WRB, exposed end grain, missing corner insulation, discontinuous air layer, closed roof ventilation path, unvented insulated roof unresolved, site grade/discharge unknown, continuous-insulation opening/edge adjustments, uninsulated roof unsupported. Seeded example shows 3 errors + 5 seeded defect issues/warnings plus unresolved site drainage/dew-point warnings. Repairing one defect removes only its issue and changes R; unrelated defects/unknowns remain.
- **Continuous insulation substitution:** `setContinuousInsulation` wall/roof thickness; 2 in wall EPS adds R, adds `eps-rigid-2in-4x8` purchase (7 panels at fixture area ×1.1 waste / 32 sq ft) and flags `+2.00 in` jamb extensions/head flashing/sill/trim/WRB integration; roof 1 in adds roof-edge/drip-edge/fascia/vent adjustments. Preview is non-committing; discard restores exact revision/R/basket.
- **Planter / deck box containment:** free-draining (no standing reservoir, 10% transient moisture only), water-retaining (intentional reservoir depth, overflow elevation, freeboard, 8.7–10.5 gal net standing reservoir for default planter at tested settings, saturated medium + reservoir wet load, impermeable liner + overflow bulkhead + liner safety unresolved), self-watering (bottom reservoir, overflow/fill tube, wick fabric, aeration/water-quality unresolved); three-mode comparison table at the same interior dimensions; clogged overflow and leak-near-wood are distinct errors; porous liner in reservoir mode errors; deck box blocks retained-water/self-watering with `box.retained-water-undesirable` and is labelled rain-shedding, not waterproof or submersible. All loaded weights are labeled as geometry/load screening and do not prove structural adequacy.
- **What this is not:** not a fluid/hydraulic simulation, watertightness test, hygrothermal simulation, energy-code compliance, structural design or sealed engineering. Site grade, soils, frost, discharge destination, product permeance, fire rating and local code remain unknown/out of scope. Product coverage/prices for new envelope items are sample estimates.

### G. Independent fabrication auditor (separately runnable)

- Every export now contains `fabrication-manifest.json` (typed units, project/revision fingerprint, allowances, physical stock copies, demand units, cuts with positions/kerf/trim/exact-factory flags, geometry solids, hardware, steps with hardware and part dependencies, accessory obligations, known limits) and `floor-layout.svg`.
- `scripts/audit-fabrication.ts` (`npm run audit:fabrication -- <export-folder> [--json out]`) reads **only** `fabrication-manifest.json`, `project.json`, `shopping.csv`; it does not open the live database or import allocation helpers. It reconstructs supply/demand and independently checks: packet format, project vs manifest fingerprint/revision, allowances, summary counts, unique stock IDs, demand unit uniqueness/quantity expansion, one cut per unit, no orphan cuts, stock kind/material/section/thickness/grade/treatment/exposure/species compatibility (including explicit resaw validity), sheet placement bounds/kerf/overlap/area/yield, linear cut order/position/trim/kerf/overflow/leftover, unit→solid mapping order (catches swapped identical siblings and false ambiguous flags), section/dimensions vs modeled solid extents, hardware pack/shortfall/price arithmetic, step hardware references, orphan hardware, missing waterproofing accessory obligations (roof drip edge and underlayment derived independently from geometry/steps plus listed accessories and project envelope obligations), and shopping.csv reconciliation (purchases, pack counts, shortfalls, quantities, stock copy counts). It never repairs/mutates the frozen manifest.
- CLI exit codes: 0 pass, 1 audit errors, 2 usage/missing manifest. Issues include affected label/partId/unitId/stockId/stepId and fix hint; UI errors by affected part are in the audit JSON (not yet a dedicated in-app error navigator).
- Live resolved workshop packet audit (observed): **91 demand units, 91 cuts, 82 physical stock copies (13 shop-stock, 69 purchased), 22 hardware lines, 66 purchased packs, 0 errors, 0 warnings → PASS**. Artifacts: `docs/round-3/examples/workshop-fabrication-{manifest,audit}.json`.
- Tamper tests (calculated): all 11 seeded projects audit PASS before tampering; tampering a section, sheet thickness, stock ID, swapping worktop sibling solid links, marking a uniquely-mappable unit ambiguous, overflowing kerf/trim, removing hardware referenced by a step, adding an unreferenced hardware line, removing drip edge/flashing accessory, changing summary counts, editing shopping.csv packs, renaming project, or bumping project revision are each detected. No corrected-revision generator is wired to the audit output yet (manual corrected edit → new export).

### H. Interface and responsive work

- Task-mode bar: Design, Inspect & layers, Floor Layout, Cut & Buy, Build, Water & Heat, Section; All-tools menu lists every inspector/stage/results tool. Existing results tabs are grouped in a wrapping toolbar (no off-screen horizontal strip); old smoke selectors remain valid.
- Collapsible project sidebar and inspector (topbar toggles); Floor Layout mode collapses the inspector by default for the seeded workshop; `results-dock` shrinks to 176 px in floor mode for canvas space.
- Toasts moved out of overlay into an in-flow status strip above the header so they never cover labels, controls or results.
- Floor-buildup example now opens on a **dimensioned computed section** (`detail` stage) instead of an empty 3D room, with Build-up controls and “View 3D room” one click away.
- Phone ≤820 px: project sidebar becomes overlay and closes after choosing a project; workspace inspector stacks above stage; audit tap targets/paths still limited (tested 390×844 and 820×1180 no horizontal page overflow; screenshots 48–51).
- Focus-visible outlines, reduced-motion media query, prefers-contrast border strengthening added.

### I. New/changed core files

- New engine: `src/engine/stockCompatibility.ts`, `unitMapping.ts`, `fabricationManifest.ts`, `floorLayout.ts`, `layers.ts`, `envelope.ts`.
- New audit: `src/audit/fabricationAudit.ts`, `scripts/audit-fabrication.ts`.
- New UI: `src/web/Round3Panels.tsx`; modified `App.tsx`, `Viewport3D.tsx`, `Round22Panels.tsx`, `styles.css`.
- New test/script: `tests/round3.test.ts` (12 tests), `scripts/smoke-round3.mjs` (49 checks); `package.json` scripts `audit:fabrication`, `smoke:round3`.
- Changed: `inventory.ts`, `types.ts`, `operations.ts`, `analyzeCore.ts`, `bomView.ts`, `drawings.ts`, `reports.ts`, `exports.ts`, `store.ts`, `index.ts`, `catalog.ts`, and components `helpers.ts`, `workbench.ts`, `shed.ts`, `planter.ts`, `deckbox.ts`, `shelving.ts`.

## 3. Verification actually run (final tree)

| Check | Result | Evidence |
|---|---|---|
| `npm run build` | **PASS** (`tsc -b` + Vite; chunk-size warning only) | terminal |
| `npm test` | **PASS 70/70** — engine 16, acceptance 8, v2 10, round2 17, round22 7, round3 12 | `docs/evidence/acceptance-latest.*`, `tests/round3.test.ts` |
| `npm run acceptance` | **PASS 21/21**; example bundle 17 files + ZIP (~174 KB) | `docs/evidence/acceptance-latest.md/.json`, `docs/examples/shed-tennessee-accepted/` |
| `node scripts/smoke-ui.mjs` on clean seeded test data | **PASS 53/53**, zero console/page errors | `docs/evidence/ui-smoke-run.log`, `ui-smoke-latest.json` |
| `node scripts/smoke-round22.mjs` on same clean data after classic smoke | **PASS 41/41**, zero errors | `docs/evidence/ui-smoke-round22.log`, `.json` |
| `node scripts/smoke-round3.mjs` on same clean data after both | **PASS 49/49**, zero console/page errors | `docs/evidence/ui-smoke-round3.log`, `.json`, screenshots `04…51` |
| Independent audit CLI on all 11 seeded projects | **PASS 11/11** (script audit-all run during development; live resolved workshop PASS stored in examples) | `docs/round-3/examples/workshop-fabrication-audit.json` |
| Live migration/restore private-copy test | **PASS** 10 → 11 projects; shed rev 11 preserved; example added once; reopen no duplicate | terminal, unit test migration case |
| Live app health after restart | **observed** 11 projects, active workshop rev 2, 0 errors, 14 warnings, $3,185.70 | live API; screenshot `docs/round-3/examples/workshop-live-floor-layout.png` |

Measured timings (local, observed): workbench floor layout build 1.7 ms; layout + standalone SVG 2.4 ms; workshop `analyzeWithoutSearch` 22 ms average; full shed/workshop `analyzeProject` including 61-candidate shed search ≈ 1.24 s. Server operation/diff now uses a revision+inventory/catalog memo and reuses the next analysis as final (previously up to three analyses per edit); GET analysis is cached. Headless browser suite runtimes are on the order of the log timestamps (UI ≈ 3–4 min, Round 3 ≈ 2–3 min) and are not optimized as benchmarks.

## 4. What could not be established / remains incomplete

- **Independent auditor UI navigation**: audit JSON issues are structured by unit/part, but there is no in-app audit tab that jumps to the affected part; the CLI and exported report are the interface. No auto-generated corrected revision from audit findings.
- **Manufacturer hardware** (Blum CLIP top/TANDEM/side-mount, drilling sheets, linkage poses, tool-body/battery access) remains **out of scope/unsupported**; Operate is still labelled illustrative fixed-pivot/linear sampled collision screening. No new manufacturer claims were added.
- **Windows/decks/CMU/ICF engines** remain unsupported; CMU palette items are reference objects only.
- **Floor Layout**: deterministic arrangement only (no drag-rearrange saved per project); Fit All is an overview for large whole-house jobs; no tiled letter-size print or individual cut cards; PNG/PDF generated in browser rather than server (server has SVG in packet).
- **Layers**: camera positions/split sizes/named-view camera not saved; analytic envelope layers are not modeled as 3D solids so cannot be visually peeled (use Present = physical removal); exports always complete, so visual hiding is not reflected in exported packet.
- **Water/thermal**: not a fluid or hygrothermal simulation; no drainage capacity, wind-driven rain loads, capillary/air-leakage modeling, moisture accumulation over time, cooling loads or code compliance. Unknown site grade/discharge, product permeance and fire limits are explicitly unresolved. Envelope/water prices and coverage are sample estimates. Planter reservoir volumes are geometry × stated assumptions, not tested capacity or structural approval.
- **Community/real-world hardware prices/stock** unaffected: no live retailer data; live AI provider still untested (no API key).
- **Mobile**: no touch-optimized drag palette or dedicated offline PWA beyond the existing portable checklist; phone layout tested only for no horizontal overflow and basic visibility.
- **Accessibility**: keyboard Escape/layer shortcuts/focus-visible/reduced-motion added, but not a full screen-reader/WCAG audit.
- **Performance**: whole-shed shed search remains ≈1.2 s per uncached operation; large-job floor layout/PNG rendering timing was not profiled beyond the shed fixture.

## 5. Exact commands to reproduce

```powershell
cd C:\Users\Owner\Desktop\BuildWorks
npm run build
npm test
npm run acceptance
npm run audit:fabrication -- exports\<export-folder>
# Isolated clean-data browser suites (separate data/port; stop existing server first or use another port/data dir):
# $env:PORT='8799'; $env:BUILDWORKS_DATA_DIR="$env:TEMP\bw-r3-test\data"; $env:BUILDWORKS_EXPORTS_DIR="$env:TEMP\bw-r3-test\exports"; npx tsx src/server/index.ts
node scripts/smoke-ui.mjs http://127.0.0.1:8799
node scripts/smoke-round22.mjs http://127.0.0.1:8799
node scripts/smoke-round3.mjs http://127.0.0.1:8799
```

Direct steps in the live app: open **Intermittently heated workshop shed — water, air & insulation** → Floor Layout + linked 3D (default); click a piece → Selection inspector shows unit id, stock ID, operation, linked solid; **Water & Heat** → repair a seeded defect, Preview 2 in wall foam, Discard; **Inspect & layers** → hide roof finish, Show all, Peel/Restore; open **Cedar slat planter box → Water & Heat** → free-draining → water-retaining → clog overflow/leak toggles; open **Outdoor storage bench → Water & Heat** → deck-box preset → try retained-water; open **Doorway floor buildup** → default section detail; **Export bundle** → `fabrication-manifest.json` + `floor-layout.svg` audited by CLI.

## 6. Checkpoint / resume notes

- Work is committed on local branch `round-3`; it was **not merged, pushed or published** because the Round 3 assignment explicitly prohibits publishing/pushing. Remote `origin`/`main` remain at `af81695`. Local backups are ignored and not published.
- If continuing, highest-value next work: (1) in-app audit findings panel with affected-part navigation and corrected-revision export; (2) a guillotine executable cut-sequence planner + label printing + automatic remnant return to shared inventory; (3) qualified manufacturer hardware kinematics/tool-body access; (4) window/deck/CMU/ICF engines from current official sources only; (5) floor layout server-side PNG/PDF and tiled printing; (6) full phone/touch interaction and accessibility audit. See `docs/round-3/rule-coverage.md` and `REMAINING-WORK.md`.
