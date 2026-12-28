# Round 4 rule coverage — tested / partial / unsupported

Date: 2026-12-27. Status legend: **DONE** = implemented and exercised by automated tests or probes; **PARTIAL** = real subset implemented, remainder documented; **NOT DONE** = explicitly unsupported or unverified, no claim.

## 1. Auditor blind spots and legacy compatibility

| Requirement / rule | Status | Exact diagnostic / evidence | Tests |
|---|---|---|---|
| Legacy v1 packet still verifies; clean baseline 0/0 | DONE | Frozen `docs/round-4/frozen-round3/workshop-*` passes 0 errors/0 warnings in probe and tests | `tests/round4.test.ts`; `probe-after-round4.log` |
| Unknown packet version | DONE | `PACKET_VERSION_UNSUPPORTED` only; no silent pass/fail | round4 test (`version = 99`) |
| Used stock with initialQty 0 | DONE | `STOCK_CAPACITY` error, `stockId` scope | round4 legacy + native probes |
| Stock with cuts reports zero/negative usage | DONE | `STOCK_USAGE_CONTRADICTION` error, `stockId` scope; `STOCK_USAGE_RANGE` / consumption on unused stock also checked | round4 |
| Duplicate physical copy identity | DONE | canonical parent+copy index resolved; `DUPLICATE_PHYSICAL_COPY` error naming both stock IDs | round4 |
| Negative sheet cut order | DONE | `CUT_ORDER_INVALID` error, unit + stock ID | round4 legacy/native |
| Repeated sheet order on multi-piece sheet | DONE | `CUT_ORDER_DUPLICATE` error (order >= 1 sequential; gaps → `CUT_ORDER_GAP`) | round4 legacy/native |
| Step cycles: self, 2-node, 3-node; missing prerequisites | DONE | `CYCLIC_DEPENDENCY` error with step ID and path; `MISSING_DEPENDENCY` | round4 |
| Empty floor step unit list with part/step references intact | DONE | `MISSING_INSTALLATION_UNITS` error with step ID + omitted count; wrong/unknown units → `INSTALLATION_UNIT_MISMATCH` / `UNASSIGNED_INSTALLATION_UNIT` | round4 |
| Skid translated 1,000 in | DONE | `SOLID_OUTSIDE_SPACE` + `SPATIAL_DISCONNECTED` errors on solid/part IDs; assembly translation control passes | round4 legacy/native |
| All 12 prior rejection cases retained | DONE | probe rejects all 20 mutations; round4 asserts prior codes | `docs/round-4/probe-after-round4.log`; round4 |
| Legitimate counterexamples | DONE | distinct copies of one lot, multi-cut sheet, spare pack hardware, unused non-installed offcut, translated assembly, clean seeded projects | round4 |
| Room bounds / contact/support coherence | PARTIAL | room-bounds (`SOLID_OUTSIDE_SPACE`) and box-contact graph connectivity (`SPATIAL_DISCONNECTED`) implemented; full finite-element/connection engineering remains out of scope | round4, auditor |
| Project-derived obligations | DONE | `MISSING_REQUIRED_OBLIGATION` survives removing a required component from every manifest list (shed floor-skids test) | round4, auditor |
| Stale file binding | DONE | v2 `shoppingCsvFingerprint` + `STALE_SHOPPING_FILE`; project/revision fingerprint binding retained | round4, auditor |
| Legacy packets lack guillotine plans | DONE (explicit skip) | v1 has no `sheetCutPlans`; check is skipped and not claimed; v2 has 27 checks including replay | auditor, probes |
| Independent standalone run under plain Node | DONE | Auditor has no runtime imports from generator modules; probe runs with `node` directly (no tsx/loader) | `probe-after-round4.log` |

## 2. Material qualification

| Requirement | Status | Evidence / tests |
|---|---|---|
| Derive applicable requirements from material/name encoding, intended use, member, explicit fields | DONE | `derivePartQualification` in `src/engine/stockCompatibility.ts`; each requirement records basis (`explicit` / `material-name-encoding` / `member-use`) and blocking flag |
| Treated lumber / ground-contact skids | DONE | Ground-contact skid derives treatment `ground-contact` + exterior; eligible ground-contact stock verifies; above-ground treated 4×4 rejected by allocator before scoring and an eligible product bought instead | round4 qualification test |
| Missing grade for grade-dependent use (rafter #2) | DONE | Missing/`stud` grade → incomplete, blocking grade requirement; `#2` verifies | round4 |
| Nonstructural control (interior cabinet shelf) | DONE | requirements empty; fields listed `not-required`; evaluation `not-required`, no blocking/missing | round4 |
| Cedar species/exterior, plywood/OSB exterior, OSB sheathing span rating | DONE | cedar derives species+exterior; OSB sheathing grade non-blocking missing evidence unless explicit grade blocks; placeholder text ("confirm…") never counts verified | round4 |
| No invented properties / not every field for every part | DONE | No defaults invented; `not-required` classification tested | round4 |
| Propagate through stock, allocation, manifest, independent audit | DONE | Inventory bins effective fields; blocking requirements enforced in allocator; v2 manifest demand `qualification`/`assignedStockId`, stock effective fields, `qualificationSummary`; auditor `QUALIFICATION_EVIDENCE_MISSING` (warning/error) and `MATERIAL_QUALIFICATION_FAILED` (error, exact unit/stock) | round4; audit-all |
| Dimensionally correct but ineligible product | DONE | Tampered native stock treatment → `MATERIAL_QUALIFICATION_FAILED` on skid unit/stock | round4 |

## 3. Physical envelope geometry (no defect switches)

| Requirement | Status | Evidence / tests |
|---|---|---|
| Start without preset defects; derive from geometry | DONE | `evaluatePhysicalEnvelope` in `src/engine/envelope.ts`; seeded example and tests have zero active defect flags |
| Delete/shorten insulation piece; actual missing/net area excluding openings, overlap/gap positions; vary gap | DONE | grid-area computation; test: net 9,792 sq in (gross 11,520 − window 1,728), missing 1,152 → 576 → 0 sq in with coverage/percentage and gap rect updates | round4 physical tests |
| Block weep with physical trim; move real obstruction resolves | DONE | `envelope.blocked-drain` error with blocked width/area/segments; moving x or y out of band clears; two obstructions produce 12 in/segments | round4 |
| Reverse/short lap | DONE | `envelope.reverse-lap` error, `envelope.lap-short` warning with measured vs required; correcting geometry clears; roof/wall route steps fail accordingly | round4 |
| Interrupt air barrier at penetration; sealed/intentional excluded | DONE | `envelope.air-layer-discontinuity` warning with unsealed area/position; sealing clears; 36×48 intentional window excluded from net insulation and not treated as air gap; product sealing unverified | round4 |
| Pinch/close eave passage | DONE | `envelope.pinched-vent-path` error (34/48 in open), variation 46/48 flagged vs moved clear passes 48/48; full block `envelope.closed-vent-path` | round4 |
| Intentional opening obligations | DONE (as review obligation) | `envelope.window-opening-obligations` warning, source `unsupported`, framing (header/king/jack/cripple/sill) and weatherproofing (head flashing/sill pan/WRB integration) lists; status `review-required`; not an approval | round4, UI, report |
| Unaffected second wall | DONE | Wall B 100% coverage, no findings | round4 |
| Source/evidence classes (measured/user-reported/inferred/scenario-only/unsupported) | PARTIAL/DONE | UI badges + messages label `inferred`, `unsupported`, `measured/user`, scenario fixture defect switches remain labeled scenario-only; physical inputs are supplied geometry | UI smoke, envelope panel, report |
| Visible path in plan, section, 3D | PARTIAL | 3D overlays, 2D Plan SVG + exported plan.svg overlays, wall-elevation SVGs (section-like elevation) in Water & Heat; not a full 3D cutaway section solids engine for envelope layers | round4 plan SVG test, UI smoke |
| Peeling layers without changing results; physical replace and recheck | DONE | Layer tree is visual-only; `Present` physical removal + continuous insulation substitution re-evaluate results (Round 3) | round3 tests |
| Real window framing/weatherproofing 3D solids | NOT DONE | Obligations only; no sourced window/framing/flashing engine or product instructions | limits |
| Planter overflow / rain-shedding box controls | DONE (Round 3 preserved) | Planter containment modes, overflow/wet loads; deck box rain-shedding retained-water block | round3 tests |
| Code/site verification | NOT DONE | Exact jurisdiction/edition/amendments/site data unresolved; never claimed | statuses/limits |

## 4. In-app audit and corrected revision

| Requirement | Status | Evidence / tests |
|---|---|---|
| Audit from interface with checks run/failed/unsupported/missing inputs, separated categories | DONE | Audit mode/tab; 5 categories + explicit NOT ESTABLISHED card; 27 checks listed; readiness text | UI smoke 26/26; `AuditPanel` |
| Concise readiness, never approval | DONE | "Quantities and links reconcile… not an approval"; warnings separated from errors | UI smoke |
| Click issue selects part/unit & stock, measured discrepancy | DONE | Clicking `QUALIFICATION_EVIDENCE_MISSING` selects unit/part and opens Inspector selection with stock copy, unit ID and measured message | UI smoke |
| Corrected revision preview with cost/cut/rework diff | PARTIAL | Preview endpoint returns non-committing operation preview for known accessory/obligation fixes using existing preview banner/cost/cut diff; unsupported classes (qualification evidence, stock IDs, counts, cycles) return explicit refusal. No auto-fix for every class; not exercised in UI smoke for a positive accessory case | server route, AuditPanel, round4? (positive preview not in round4 test) |
| Frozen originals / actual purchases intact | DONE | Audit is read-only; preview does not commit; frozen packet files unchanged (test asserts baseline JSON unchanged) | round4 |

## 5. Workspace / print / phone / cut sequence

| Requirement | Status | Evidence / tests |
|---|---|---|
| One obvious active task; project/inspector collapsible; overflow menu; canvas fits | DONE | Only active mode highlighted; Design not highlighted in Floor Layout; sidebar/inspector collapsible; All tools menu | UI smoke |
| Resizable layout/model split; full-screen focus; reversible | DONE | Draggable separator persisted in storage; full screen toggle + Esc | UI smoke (split width changed 608→738 px) |
| Minimap auto-collapse when everything visible | DONE | Auto-collapsed at Fit All; appears on wheel zoom; Fit All collapses; pin option | UI smoke, round3 smoke updated |
| Estimated subtotal + unpriced items wording | DONE | Topbar "Est. $… · N lines · M unpriced"; Purchases shows priced subtotal/unknown-price count; no checkout guarantee | UI smoke |
| No overlap 1366×768 | DONE | Audit page overflow 0; earlier overlap fixes retained | screenshot `57`, UI smoke |
| Phone/touch/reduced motion/125% zoom/WCAG full audit | PARTIAL | Phone viewport cut workflow page + collapsible overlay/sidebar + focus styles/reduced-motion CSS retained; full WCAG audit, 125% browser zoom and dedicated touch drag not verified | limits |
| Print labels | DONE | `renderCutLabelsHtml` + `/api/projects/:id/labels` + bundle `cut-labels.html`; one label per unit with unit ID, size, material, stock, ops, edges, step, checkboxes | round4 printable test; UI smoke endpoints |
| Tiled pages | DONE | `renderFloorLayoutTiledHtml` + `/floor-layout/tiled` + bundle `floor-layout-tiled.html`; viewBox crops with overlap, row/col/page index, print CSS | round4; UI smoke |
| Full single-page export | DONE (Round 3 preserved) | floor-layout.svg, in-app SVG/PNG/PDF | round3 tests |
| Phone cut workflow | DONE (local checklist) | `cut-workflow.html` + `/cut-workflow`; viewport, per-stock guillotine steps, unit checklist tap ticks in localStorage only, journal disclaimer | round4, UI smoke |
| Physical sheet cutting order separate from placement indices | DONE | `src/engine/cutSequence.ts`: split/trim cuts, kerf bands, remaining piece, factory edges; adopted alternatives marked; infeasible flagged with blocking IDs; UI Cut list + BOM bin, report, manifest, phone page | round4 guillotine tests; UI smoke |
| Validate cut against remaining piece, kerf, grain, factory edges | DONE (geometry) | `planSheetGuillotine` + `verifyGuillotinePlan`; independent auditor replay; grain-locked orientation respected in alternative search; actual blade/table/clamp access remains shop verification | round4; auditor |
| Interlocked layout that packs but cannot be cut by straight cuts; provide alternative | DONE | 6×6 pinwheel rejected (blockers A–D) + guillotine alternative verified; real seeded workbench/garage sheets auto-rearranged where possible; 2 blocked sheets reported | round4 |
| Actual short cut + carry recovered offcut into different project once incl. restart | DONE | Global offcut assets in physical journal with `originProjectId`; project B recovery offers carried offcut once; consumed globally; control C excluded; Store restart persists; ledger shows `remainingQty 0`/`consumedBy` | round4 offcut test |

## 6. Unseen request and provider

| Requirement | Status | Evidence |
|---|---|---|
| Live provider compose outside templates with real tool path | NOT TESTED | No API key on machine; status `hasKey:false`; no live model claim |
| Unscripted brief captured with constraints/measurements/missing inputs | PARTIAL | Exact prompt through real in-app local parser → new garage project, fixed-height constraint, owned circular saw+drill, placeholder T+D model, 8 open unknowns, reply states unsupported/unestablished; response generated by limited keyword parser, not a live LLM |
| Reusable primitives, joints, opening details, patterns, typed edits, persistent IDs | PARTIAL | Existing typed operations + persistent component/node IDs (Round 2/3) used; new `addUnknown` typed op added; no custom insert/wing/door-hidden drawer generator |
| Specific object "flip only this one", caster/thickness/door hardware, intermediate collision, blocked battery, assembly order, manufacturer slide/hinge docs | PARTIAL / NOT DONE | "flip only this one"/duplicate+independent params exist (Round 2); intermediate motion envelope/collision exists; manufacturer hinge/slide kinematics/drilling/tool-body/battery access not modeled |
| Show simplest option + savings borrowing better saw | DONE as tool-report explanation | Owned circular saw+drill only; tool report lists missing tools incl. table-saw and 16 outsourced rip parts; reply explains borrowing table/track saw converts rips to in-house, material cost unchanged, outsourced fee avoided, no live rental price/dollar invented |
| Can biggest bin be removed with car parked? | NOT ESTABLISHED (honest) | Reply says NOT ESTABLISHED; fixture has parked-car envelope but biggest-bin geometry/withdrawal path not modeled; recorded open unknown |
| Held-back variation after development | DONE | Second prompt (5 mismatched bins 20×14×10, fixed height 46 in, track saw) maps new values; 46 in tote bay passes, 0 errors; constraint remains fixed when later height edit applied |
| Local simulated provider test (tool calls, invalid JSON, round limit, timeout, cancel/stale/corrupt) | DONE (subset) | Loopback mock tests: tool loop success + typed op commit, malformed args, non-JSON response, HTTP 401 masking, round limit, timeout, missing key/disabled, no silent fallback. Not tested: real cancellations via UI, stale preview during provider run, corrupt provider JSON structure beyond non-JSON |

## 7. Remaining scope (Round 4 brief continuation)

| Area | Status / note |
|---|---|
| Deck attachment / DCA 6 / independent support / stairs / guards | NOT DONE (no new engine; unresolved lead) |
| Window engine with sourced framing/flashing geometry | NOT DONE (obligations only) |
| CMU / ICF course layouts | NOT DONE (palette reference items only) |
| Live procurement / supplier identity vs manufacturer acceptance | PARTIAL (Round 2/3 snapshot catalog + status distinctions retained; no live store) |
| Room-aware drag/snap, human reach, kit import | Partial / not done (Round 2 palette/drag basics retained) |
| Startup transient failure / occupied port / existing instance / crash recovery | Preserved Round 2 tests (corrupt backup, stale revision, idempotent appends); launcher lifecycle unchanged; no new port-contention stress phase added this round beyond clean isolated startups on 8799 |
| Migrations / cancellation / stale previews / undo | Round 2/3 tests still pass (86/86); Round 4 seeded-example migration idempotent |
| Unseeded end-to-end, second variation, original accepted shed and workshop | Covered: acceptance local flow + unseen brief + variation; seeded shed rev 11/workshop preserved (migration tests) |
