# Round 6 rule coverage — implemented / partial / unresolved

Legend: DONE = implemented and verified in final tree; PARTIAL = useful slice with explicit limits; UNRESOLVED = not implemented or not verified; all claims grounded in tests/transcripts.

## 1. Patch integration & roof edge datums

| Requirement | Status | Evidence |
|---|---|---|
| Reproduce original probe before edits on Round 5 | DONE | `transcripts/final-verification.txt`; 205 crossings / 3014 unverified / span mismatch before |
| Apply/check patch; check.mjs; sweep.mjs; build; test | DONE | patch clean; 3,076 panel layouts + 12,292 rafter layouts PASS; 4800 sweep n=205 rejected, acceptedBad=0, maxDelta 1.4e-14, maxLengthError 5e-9 |
| Prevent crossed profiles reaching meshes/templates/shopping | DONE | joint.status failed for crossed/unsupported; invalid deck/rafter inputs throw RangeError; placeholder blocks |
| Validation appears on preview RangeError; preserve last valid revision; no stale preview | DONE | server preview catches RangeError -> 422 `PREVIEW_GEOMETRY_INVALID`; UI clears preview on failure and keeps committed revision |
| Open-seam span equation (2=95.875, 3=143.875) and distinct wall/target/achieved/extra/per-end projections | DONE (panel detail) | `roofDeckDepthFor`, `RoofModel.deck`, `tests/round6.test.ts`, UI deck section |
| Inset/extra not treated as automatic code failure; options shown; explicit accept | DONE (panel detail) | warnings + readiness holds; UI options with sheet cost sample, cuts/tooling/constraints; preview/accept for projection/depth; hard footprint not changed silently |
| Special cases (greatest 12-panel limit, zero/1/6/12, 1/16 boundaries, 99/99.5 depths) | DONE/guard | widths/target loops, RangeError for >12 strips, `rafterStations` tests incl. 99/99.5; panels not stretched |
| 3 in built-up ridge = two separate plies/parts/units/stock links; audit rejects missing/coincident/shifted/swapped/double-counted | DONE (held) | `tests/round6.test.ts`; two solids `s-ridge`, `s-ridge-ply-2`, two linear parts, two stocks, audit error `ROOF_RIDGE_CONNECTION_UNRESOLVED` |
| 2/2.5 in placeholders invalid and not purchasable | DONE | placeholder solid has no partIds, no part/cut/purchase; `ROOF_RIDGE_PRODUCT_UNSUPPORTED` |
| Old v2 packets readable | DONE | auditor falls back `ridgeSolid` when `ridgeSolids` absent; legacy suite passes |
| Individual panel solids replace slope-wide solids; identity across scene/manifest/purchase/floor layout/cut list/selection | DONE | each panel has unique solid/part-unit mapping, manifest panels/seams; tests mutate middle/last panels; unit mapping 1:1 |
| Gross vs net panel area reconciled; gaps not reused as panel material | DONE | `panelMaterialAreaSqIn + seamGapAreaSqIn = coveredPlanAreaSqIn`; auditor checks emitted surface area vs declared |
| Seam backing check (rafter vs blocking); 99/99.5 comparison | DONE (hold reported) | `roof.seam-backing`; D=96 centre seam unsupported, 99/99.5 rafter stations tested; blocking not auto-added (reported/hold) |
| Installed finite-face contact at every station incl. rotated/translated, Z overlap, area, volume; middle/last mutation | DONE | `verifyInstalledRoofContact` + auditor installed loop; tests gap/excess/ridge offset/partial Z/seat drop/rotX/remove middle/final; Y-rotation 30° control passes |
| Hidden/clipped states not treated as removed; hidden geometry audited | PARTIAL | packet audit uses manifest geometry regardless of UI hide/clip; no separate viewport cutaway manifest field test (UI hide is visual-only) |
| Tail-heel conflict, invalid inputs reported with controlling dimensions | DONE | `roof.tail-heel-conflict`; tests |

## 2. Fabrication intelligence & purchasing

| Requirement | Status | Evidence |
|---|---|---|
| Cross-sheet reassignment for formerly blocked sheets; record before/after IDs; prove cutting order | DONE | `reallocateBlockedSheets`; workbench + garage-workshop all bins feasible, `crossSheet` metadata, audit PASS, no blocked warnings |
| Rotation when permitted, stock/tool/price alternatives | PARTIAL | guillotine packer respects `canRotate`/grain; price/stock alternative if infeasible is reported by held warnings; no interactive priced alternative optimizer |
| Offcuts/reconciliation | DONE (existing) | Round 4 offcut/journal tests still pass; cross-sheet moves do not change purchase counts or unit counts (tests) |
| Novel bench purchase/return delta after some stock bought | PARTIAL | exact sample-estimate delta with default vs empty shop inventory in transcript; no live retailer prices/returns |

## 3. Core deliverable — compose a design with no template

| Requirement | Status | Evidence |
|---|---|---|
| Generic validated primitives, attachments to faces, offsets, patterns, stock profiles, editable dims, motions, hardware | DONE | `components/composed.ts`, `composedGeometry.ts`, typed ops in `operations.ts`; validation tests; pattern resolver |
| Flows to stock, manufacturing, installation, BOM, exports, audit | DONE | board -> linearPart, panel -> sheetPart, bought -> item/step, motions -> scene motions; export audit PASS 0/0 |
| No arbitrary code execution | DONE | data-only validated primitive fields; unknown keys rejected |
| Novel rolling bench via actual coding agent / CLI, empty project, no source edits between requests | DONE | `novel-bench-*.json` + `transcripts/novel-bench-cli.txt`; empty create CLI; 38 primitives + constraints |
| Fixed height, sloped garage floor, leveling vs rolling states, stability limits | PARTIAL/DONE | height pass 38.500 = 38.500; slope 1.25% -> 1.200 in adjustment vs 1.500 planning range; rolling state flagged repositioning-only; stability/tipping analysis not implemented |
| Six individually measured mismatched totes preserved; largest extraction | DONE | 6 distinct reference bins/sizes, no overlap; all extraction motions clear; obstacle test blocks Tote 3 |
| Removable saw insert | PARTIAL | insert plate lifts out clear; actual saw mounting/blade slot/guard/riving knife NOT modelled |
| Folding wing | PARTIAL | single wing swing motion clear (approximate vertical hinge); actual fold-down bracket kinematics/support/load not modelled |
| Pull-out drawer behind hinged door | DONE/approx | closed-door block -> door-first sequence clear for both drawers; intermediate simultaneous warning; runner motion linear approximation |
| Door/drawer together, intermediate collision, bin extraction, disassembly | PARTIAL | intermediate interference warning, sequenced access, extraction, saw insert lift, wing swing, hardware disassembly via steps; full disassembly sequencing not modelled |
| Manufacturer-specific hinge, side-mount and undermount runners, documented limits, mounting/drilling/machining | PARTIAL (honest planning refs) | catalog entries for Blum CLIP top 155 71B7550, Blum TANDEM 563H, side-mount 18 in, leveling feet with notes; current instructions NOT verified; drilling/machining geometry not modelled |
| Drill approach incl. screw/bit/battery/hand/withdrawal; two drills equal reach different body | PARTIAL/DONE | two profiles equal reach 2.5 in, compact body 3.0 vs large 7.5; AABB envelope sweep; install-order solved; hand/withdrawal/chuck approximated |
| What to measure / compromise / synthetic measurements with 2 conflicts + remedy | DONE | assumptions/unknowns + report/transcript: tote 3 width conflict + tote 2 height conflict -> two measured shelves/widest bay remedy; labeled synthetic |
| Borrow track saw / move drawer / one wing removable variants | PARTIAL | transcript: track-saw tool delta, drawer move effects, single-wing note; second wing not built |
| Held-back different non-roof/non-workbench request via CLI, modify one repeated component, persistence/BOM/export | DONE | wall-mounted lumber rack, arm 3 18->24 only, audit PASS, cutlist before/after, stored revision |
| Live DeepSeek/hosted provider exercise | UNRESOLVED | no authorized key present; no live call; external CLI agent route exercised; mock/parser distinction preserved |

## 4. Display / accessibility

| Requirement | Status | Evidence |
|---|---|---|
| Immutable user name + live dimension summary; preserve renames; preview/undo/reopen/stale tabs | DONE/PARTIAL | roof demo immutable name; topbar live summary with PREVIEW; tests for name migration? user rename path not browser-tested; undo/reopen covered by unit/store tests |
| 1366×768 active detail, single pitch control, linked section visible, no overflow | DONE | screenshot 66; overflow 0, pitch bottom 641, ridge bottom 743 |
| 125% zoom / phone layout | PARTIAL | equivalent viewport 1093×614 overflow 0; phone 390×844 overflow 0 (screenshots 67/68); not real browser zoom/touch audit |
| Hide/restore, before/after, layers discoverable; fit selected joint; overlays out of way | PARTIAL | peel/restore + inspection views work; local fit exists; full-screen/resizable two-pane refactor and overlay auto-hide not completed |
| One instance linked across floor layout/3D/cut profile/audit | DONE for panels/parts via unit mapping; existing overall unit mapping tests pass | panels unique units; part/unit mapping 1:1 in manifest/tests |
| Print scale physical verification | UNRESOLVED | template HTML has calibration bar, not physically printed |

## 5. Backlog continuation

| Item | Status | Precise dependency |
|---|---|---|
| Real window through opening framing/flashing/drainage in revised shed | UNRESOLVED | needs window framing/header/jack/sill geometry, WRB/flashing/sill-pan parts, current manufacturer instructions + local code evidence |
| Attached vs freestanding deck alternatives | UNRESOLVED | needs site-specific DCA 6 edition/soil/frost/ledger/guard design + verified local code |
| Editable masonry / ICF corner/opening takeoff | UNRESOLVED | needs current manufacturer cut sheets/reinforcement tables and local code; old leads were not adopted |
| Insulation change/mixed layers/concealed defects/locked geometry/hidden vs removed layer verification | PARTIAL (existing Round 3/4 envelope tests still pass; no new Round 6 work) | further envelope engine work needed |
