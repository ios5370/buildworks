# Round 3 rule coverage — tested, partial, unsupported

Date: 2026-12-27. Exact suite denominators on final tree: **Vitest 70/70 across 6 files** (`engine` 16, `acceptance` 8, `v2` 10, `round2` 17, `round22` 7, `round3` 12); **acceptance 21/21**; **browser smoke 53/53 + 41/41 + 49/49** on clean isolated data. Evidence: `docs/evidence/`, `docs/round-3/examples/`.

Legend: **Tested** = automated unit/browser assertion on real fixture or arbitrary synthetic fixture; **Partial** = implemented on a limited scope with stated limits; **Unsupported** = not implemented, never reported as pass; **Unverified** = implementation exists but live evidence unavailable.

## 1. Physical truth and allocation

| Requirement / finding | Status | Evidence / exact limit |
|---|---|---|
| Compatibility before optimization (material, section, thickness, length/fit, grade, treatment, exposure, species, strength axis) | **Tested** | `linearStockCompatibility`/`sheetStockCompatibility`; `tests/round3.test.ts`; 326 aggregated rejected stock/unit combos in default shed fixture |
| 96 in 4x4 skid vs only 2x4 × 120 inventory | **Tested** | rejects material + smaller section; skid purchase falls to treated 4x4 × 120; 2x4 inventory untouched |
| Reverse size (4x4 for 2x4) | **Tested** | rejected without explicit resaw; accepted only with `allowResaw` tool+kerf, transform recorded |
| Identical length differing section/grade/treatment/species | **Tested** | rejects and leaves bad stock unused; matching graded stock wins; missing required properties block verified allocation |
| Compatible purchase bin left open for incompatible later cut; shuffled part order | **Tested** | both input orders produce separate 4x4 and 2x4 purchase bins; no unmakeable |
| Imported remnant/offcut compatibility + provenance | **Tested** | 60 in offcut supplies 48 in piece with trim+kerf; 4x4 remnant rejected for 2x4; parentStockId/offcut retained |
| First purchase actual supplied dimensions verified | **Tested** | undersized/too-short catalog entries become unmakeable with reason |
| One board/sheet → multiple pieces consumes one stock copy; second cut not blocked | **Tested** | one sheet qty 1 → two 24×48 pieces, one bin, no sheet purchase, usedQty 1/afterQty 0; second sheet copy remains; one board qty 2 with two 36 in cuts → one bin, used 1/after 1, leftover 23.75 in |
| Two 48 in pieces cannot come from one 96 in board with positive kerf | **Tested** | no bin has both pieces; one inventory piece + one purchased piece; leftover 47.875 in |
| Zero-part scene with populated inventory → no required stock | **Tested** | no bins/stacks/usage/purchases; all inventory remaining unchanged |
| Unused preallocated stock not billed or in BOM | **Tested** | 5 boards on hand + one 24 in part → one bin, one usage line, afterQty 4; BOM contains one bin |
| Corrected skid sourcing vs old claim | **Tested** | 0 stock/3 purchase vs old 2 stock/1 buy; $50.98 subtotal / $56.08 checkout fixture delta; report shows rejected stock |
| Rafter count 56 (14 rafters × 2 ends × 2 provisional nails) | **Tested** | description includes 56 / 14 rafters / 28 ends / PROVISIONAL / NOT a schedule; 1 lb box unchanged |
| Other multiplication/corner/pack boundaries | **Partial** | Auditor checks pack math and counts for all seeded projects; framing nails/sheathing/deck calculations remain explicitly planning allowances, not verified connection schedules |
| Explicit larger-section resaw with tool/kerf/remnant | **Partial** | model accepts only `allowResaw`, record transform + loss; does not verify actual user owns the named tool at allocation time or model ripped remnants as new stock |
| Grade/species equivalence tables beyond exact normalized match | **Unsupported** | no approved-equivalence database; only exact required/provided match or explicit catalog substitution |
| Purchased-stock reduction etc. beyond inventory | **Partial** | substitutes map key→catalog; compatibility gate may reject incompatible substitute, but no general supplier substitution engine |

## 2. Independent fabrication verification

| Requirement | Status | Evidence / exact limit |
|---|---|---|
| Separately runnable auditor on exported packet + frozen inventory snapshot without live DB | **Tested** | `scripts/audit-fabrication.ts` reads only manifest/project.json/shopping.csv; CLI tests exit 0 pass / exit 1 tampered |
| Machine-readable manifest (typed units, deps, transforms, dimensions, cut instructions, allowances, fingerprint) | **Tested** | `fabrication-manifest.json` exported; 91 units/cuts, 82 stock copies, 22 hardware lines in resolved workshop |
| Reconstruct supply and demand independently | **Tested** | auditor has own compatibility/kerf/trim/placement/unit-link/pack arithmetic; no allocation helper imports |
| Compare procurement, labels, quantities, installation, geometry both ways | **Tested** | shopping.csv reconciliation, label/unit/part checks, step hardware/part dependencies, section-vs-solid, unit-solid links |
| Detect tampered section, wrong stock ID, swapped identical siblings, impossible kerf, orphan hardware, missing waterproofing accessory, contradictory count | **Tested** | each tamper case in `tests/round3.test.ts`; live CLI failure case WRONG_STOCK_ID |
| All seeded projects audit PASS including workshop example | **Tested** | 11/11 script run; live resolved workshop audit 0 errors/0 warnings |
| Publish errors by affected part with direct navigation | **Partial** | JSON issues carry partId/unitId/label/stockId/stepId and text; no dedicated in-app audit navigation tab |
| Corrected revision offer with purchase/fabrication differences | **Partial** | user/CLI can edit via typed ops then re-export; no automatic corrected-revision builder from audit findings |
| Distinguish verified/failed/provisional/unknown/inapplicable | **Tested (core statuses)** | manifest `knownLimits`, audit severities, envelope/source labels; audit has no per-check N/A matrix beyond checked list |
| Catch missing classes of work via independent obligations | **Partial** | roof drip edge + underlayment derived independently from geometry/steps; explicit accessory/envelope obligations; no complete trade/obligation taxonomy |

## 3. Floor Layout

| Requirement | Status | Evidence / limit |
|---|---|---|
| First-class Floor Layout beside 3D/Plan; top-down continuous zoomable 2D drawing of ALL assigned physical materials | **Tested** | stage mode + mode bar; one SVG root; 82 stock copies/91 units/67 package icons in workshop |
| Boards parallel rows, sheets flat actual orientation, rolls/trim separate, packages/connectors/doors grouped; purchased vs owned vs shop stock vs unused household inventory | **Tested** | zones; measured items; unscaled strip; unused inventory list separate; doors measured; packages individual boxes |
| Individual boards/sheets, not quantity badges; actual boxes/fasteners with quantities/allocations; unscaled strip | **Tested** | one item per stock copy; package allocations; unscaled excluded from measured |
| One true scale, optional grid, sensible gaps, deterministic arrangement stable across selections | **Tested** | non-overlap test; same coordinates/fingerprint on rebuild; zoom does not change relative geometry |
| Enter actual garage/driveway size and warn if multiple batches | **Tested** | staging inputs; 20×20 ft → 8 batches; 100×100 ft → 1 batch |
| Factory edges solid, cut lines dashed, numbered ops, dimension arrows, exact lengths/widths, retained side, trim, kerf, waste/remnant hatching, holes/notches/grain/face up | **Partial** | solid stock outline, dashed cut lines, kerf/trim/remnant hatching, labels, dimensions, op codes; no explicit grain/face-up/holes/notch glyphs beyond cut-op text |
| Semantic zoom/callouts/magnification, no label overlap | **Partial** | search highlighting, labels inside/callouts above boards, zoom; no collision solver for every tiny label at every zoom, no separate lens |
| Link exact cut unit ↔ installed occurrence (P017-1 vs P017-2), reverse-select 3D, stock outline selects descendants, show all alike | **Tested** | unit mapping, BOM + floor + 3D + reverse zoom 130%; “show all alike” is available via clicking part/related highlights, not a dedicated button |
| Freeze cut labels after revisions | **Partial** | labels deterministic per revision; old revisions remain identifiable in history/export names; live project labels recompute on design changes |
| Export same scene as standalone SVG, high-res PNG, large-format single-page PDF; tiled letter, overview, cards | **Partial** | SVG/PNG/PDF downloads + server SVG tested; no tiled letter print or individual cut cards |
| Large jobs without blank margins/crash | **Partial** | 49×50 ft workshop jobs render; canvas raster capped at 7000 px/28 MP; not stress-tested at thousands of parts |
| Timeline purchased → marked → cut → assembled → complete; planned vs recorded; selection survives scrubbing | **Partial** | BOM timeline shows 4 stages + physical statuses; no separate “marked” stage or animation scrubber in floor layout |
| Workspace rearrangement without editing cut geometry | **Unsupported** | layout deterministic; no persisted custom card arrangement |

## 4. Layer visibility

| Requirement | Status | Evidence / limit |
|---|---|---|
| Searchable expandable layer tree synchronized 3D/Plan/sections/exports | **Partial** | 3D + Plan + stage drawer + inspector synced; exports intentionally complete/unfiltered, sections not filtered by layer tree |
| Group by building, assembly, location, system, material, occurrence | **Tested** | group-by system/assembly/material/location; every solid exactly once in all groupings; people/vehicles/reference groups; analytic envelope rows |
| Visibility, mixed child state, opacity, isolate, lock, zoom | **Tested** | tri-state group checkboxes; opacity range; isolate; lock skipping; 3D zoom request |
| Hide selected, show only, invert, restore previous, show all, named views, shortcuts | **Tested** | toolbar + named views + Alt+Shift H/S/I/R/A; Restore previous exact snapshot while panel mounted |
| Peeling roof finish/underlayment/decking/framing/insulation/air-vapor/sheathing/WRB/drained space/siding/interior/foundation/utilities | **Partial** | modeled solids peel roof finish, sheathing/deck, framing, openings, finishes/contents; WRB/siding/insulation/air layers are analytic rows only (no separate 3D solids); no separate underlayment solid or utilities layer |
| Co-located functional roles on one physical layer without double purchase | **Partial** | envelope analytic layers do not duplicate structural purchases; full multi-role layer mapping not implemented |
| Draggable section planes/depth sliders; solid caps/voids | **Partial** | sliders for horizontal/vertical cut with caps/voids preserved from Round 2; not draggable in-scene handles; oblique planes unsupported |
| Hidden objects still affect solver/cost/purchases; separate physical remove preview | **Tested** | hidden roof finish leaves errors/warnings/subtotal/grand/solids identical; Envelope Present=false changes R/quantities/routes |
| Display hidden counts, temporary reveal, reset; presets cannot suppress packet content | **Tested** | hidden count pills; selection revealed; exports complete; saved views visual only |

## 5. Water, air, insulation and containment

| Requirement | Status | Evidence / limit |
|---|---|---|
| Ask intended use; ask only consequential inputs; visible assumptions; no automatic insulation/poly/liner everywhere | **Tested** | unconfigured baseline shed has no envelope; preset cards; unconditioned preset has no insulation/vapor barrier; assumptions/missing inputs lists |
| Primary-source research/current local adoption | **Unsupported/unverified** | leads recorded only, not fetched/adopted; code/jurisdiction stays unresolved |
| Model boundaries/surfaces/edges/openings/interfaces, slope/laps/penetrations/discharge, trace plausible route to exit, show annotated arrows in plan/section | **Partial** | routes with steps/status/exit text; no annotated water-arrow overlay in plan/section; slope/penetration geometry not modeled |
| Roof covering/underlayment/drip edge/eaves/gutters/downspouts/site drainage | **Partial** | roof route covering→underlayment→deck→drip edge→eave discharge; no gutter/downspout sizing or site discharge; grade unknown |
| Wall WRB/drainage space/corners/foundation/sill/threshold/opening pan/jamb/head flashing; roof drip edge ≠ head flashing | **Tested (defect screening)** | reverse lap, blocked drain/weep, missing WRB, missing head flashing, exposed end grain, foundation exit unresolved; product-specific jambs/sill pan unresolved |
| Decks/ledgers, below-grade waterproofing/groundwater/flood, planter lid/base/gasket/condensation | **Partial / Unsupported** | deck ledger/flashing and below-grade engines unsupported; deck box rain-shedding warning only; planter containment modes modeled |
| Planter free-draining vs retained vs self-watering; wet zone/liner/seams/root protection/drain/overflow/freeboard/reservoir after displacement/wet mass/load; clogged overflow/leak near wood | **Tested** | 3-mode comparison, volumes, freeboard, overflow top, wet loads, liner/overflow/wick items, distinct clogged/leak/porous-liner/deckbox errors; no root-protection/seam detail or cleaning-access geometry |
| Quantify membranes/laps/returns/cap/seams/primer/sealant/tape/stock roll sizes/scraps, installation order, stage inspection, coverage drawing, manufacturer-approved test | **Partial** | layer purchase quantities with coverage × waste/lap factors; synthetic envelope installation step; no roll-layout cutting diagram for membranes, primer/sealant/tape accessory dependencies partial, no manufacturer test method claimed |
| Intended thermal/air boundary, conditioned end, gaps/compression/obstructed ventilation/thermal bridges, ICF/masonry voids | **Partial** | continuous layer stack, framing fractions, corner coverage, air barrier continuity, vent path, framed cavities; no geometric cavity/compression modeling, ICF/masonry unsupported, service penetrations not located |
| Product-specific installed thickness/R/coverage/permeability/facing/substrate/fire/exposure; cavity vs continuous; center vs whole assembly; area-weighted parallel paths; no unverified radiant/airspace credit | **Tested / Partial** | parallel-path formula independently tested; no airspace R credited; product data/listing/fire is unsupported; unknown permeance unresolved |
| Dew-point screening with limits; no mold/code claims; vented vs unvented; false precision avoided | **Tested** | screening temp/dew point/risk; explicit warnings; unvented insulated roof unresolved; vented drying path special-case; not hygrothermal simulation |
| Thickness change propagates through openings/window position/jamb/sill/head/cladding/roof edge/eaves/storage/floor/door/shelf/equipment/order/cost/schedule | **Partial** | continuous insulation flags +2.00 in jamb extensions/head flashing/sill/trim/WRB and roof edge/drip edge/fascia/vent adjustments; adds purchase line and R; does NOT move actual 3D window/door solids or openings, no schedule/task durations |
| Acceptance scene 1: convert same shed to intermittently heated workshop, compare options, real section through window and wall base, hide siding & insulation then restore identical results, physically remove a layer, thicker exterior insulation effects | **Partial** | same shed preserved + seeded workshop; layer stacks + R/basket/opening warnings + hidden-vs-removed; no stock window/siding 3D solids or window/wall-base section; hide insulation only analytic row |
| Acceptance scene 2: seed reverse flashing, blocked drain, missing corner insulation, discontinuous air layer, closed vent path; each specific issue; repair one, unrelated stay; hidden defect discoverable | **Tested** | all five seeded and asserted; repair one changes R/leaves others; hidden via layer tree still in Validation list |
| Acceptance scene 3: planter modes/dimensions/net volume/wet load/overflow/basket; reuse on deck box; slope reversal; intentional gap vs leak | **Partial** | planter modes + deckbox block + leak toggle tested; lid slope reversal geometry not modeled (warning unresolved) |

## 6. Round 2.2 carry-over and prior scope

| Requirement | Status | Note |
|---|---|---|
| Genuine conversational composition, arbitrary assemblies, external agent, provider cancellation/timeouts | **Partial / Unverified** | existing typed operations expanded; no live API key; deterministic parser only; no new mock OpenAI-compatible success-path tests added |
| Palette ghost placement/snap/align/nudge/group/mirror/custom objects | **Unsupported/Partial** | prior drag/reference presets remain; provisional ghost/snap/align/nudge not added |
| Manufacturer hardware kinematics/drilling/tool-body access | **Unsupported** | Operate still explicitly illustrative fixed-pivot/linear sampled poses |
| Real window framing/header/king/jack/cripple/deck DCA 6/CMU/ICF | **Unsupported** | research leads only; CMU reference cards only |
| Procurement: live stock, store optimizer, unknown-price handling | **Partial** | prior sample/observed/unknown price separation and preview preserved; new envelope prices are estimates; no live store stock |
| Build-day recovery, offline checklist, frozen revisions | **Partial** | prior Build log/journal/checklist preserved and tested; new layer removal/repair creates revisions/exports; no automatic remnant return to shared inventory across projects |
| GUI 1366×768, 1920×1080, 125% zoom, tablet/phone, keyboard-only, reduced motion | **Partial** | 1366×768, 1920×1080, 820×1180, 390×844 tested for overflow/visibility; 125% browser zoom not separately measured; Escape/focus-visible/reduced-motion added; full keyboard-only journey not done |
| Existing Round 1/2/2.2 scope preserved | **Tested** | 70 tests + 53/53 and 41/41 browser suites pass on clean data |

## 7. Never-pass / approval boundaries

The following are never marked approved by tests, screenshots, green badges or the audit: construction readiness (`canConstruct` remains false), sealed engineering, code/jurisdiction compliance, live store stock/prices, manufacturer hardware performance, watertightness, condensation/mold immunity, energy-code compliance, live AI provider operation, and structural adequacy of planters/decks/sheds beyond the stated planning models.
