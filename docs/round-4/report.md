# BuildWorks Round 4 report - What did the software actually verify?

Date: 2026-12-27. Local Windows checkout, Node v26.13.1, npm 11.20.0, branch `round-4` created from local descendant `5b11ac8` of published `round-3` (`02eabca`). `main` and `origin/round-3` were not changed and Round 4 was **not pushed or merged**. No credentials, private backups or user data were published.

## 1. What is running now

- Live evaluation server: `http://127.0.0.1:8787` (loopback only) on the updated Round 4 build. The live workspace preserves the accepted **Detached storage shed - Tennessee scenario rev 11**, the **Intermittently heated workshop shed rev 2**, all user projects, inventory, journal, shortcuts and launchers. Migration added one seeded Round 4 example (12 projects total).
- The Round 4 demo project is **Workshop wall — physical envelope diagnosis & repair**:
  - **rev 1** = diagnosed geometry with **no preset defect switches active**: missing lower corner insulation piece (`envelope.insulation-gap`, 1,152 sq in missing), physical trim projecting into the weep band (`envelope.blocked-drain`, 8 in blocked width / 4 sq in), unsealed service pipe penetration (`envelope.air-layer-discontinuity`, 4 sq in), roof underlayment course installed lower-over-upper (`envelope.reverse-lap`), eave inlet stuffed (`envelope.pinched-vent-path`, 34 of 48 in open), plus a real 36 × 48 in window opening excluded from net insulation area with framing/weatherproofing obligations (`envelope.window-opening-obligations`, unsupported/review-required). Rev 1 analysis: 3 errors, 17 warnings.
  - **rev 2** = repaired physical geometry: one real 24 × 48 in insulation piece added, trim obstruction moved clear, penetration sealed, roof lap reversed to upper-over-lower, eave obstruction moved out of the required 48 in passage. Rev 2 analysis: 0 errors, 15 warnings; the only physical finding left is the window-opening obligation (review-required). Window framing/weatherproofing remains an explicit obligation, not an approval.
  - Both revisions stay selectable in History (rev 1 snapshot preserved beside rev 2).
- Test automation used separate `%TEMP%\opencode\bw-r4-test` data and port `8799`; that server was stopped after verification.

## 2. Largest error discovered that the brief did not predict

**The real sheet allocator produced interlocked, non-guillotine sheet layouts in ordinary seeded projects.** The brief asked to test a rectangle layout that packs but cannot be made by full straight cuts. When the new physical-cut planner was run on the real allocator output, **3 of 5 workbench sheets and 4 of 10 garage-workshop sheets** packed successfully but had no full-length straight first cut (no guillotine sequence). A same-stock, same-parts guillotine arrangement was found and adopted automatically for 5 of those sheets (workbench 2, garage-workshop 3); **2 sheets remain genuinely non-guillotine as allocated** (one in the workbench, one in garage-workshop) and are now reported with exact blocking part IDs, a warning in the independent audit (`CUT_SEQUENCE_NOT_GUILLOTINE`) and a visible warning in Cut list / Floor Layout exports - never silently treated as cuttable.

Two smaller unpredicted defects found while doing this:

1. **Chat fresh-project creation was shed-hardcoded.** When the active project was the shed, a local-parser garage brief that requested a new `garage.rolling-totes` project did not create it (`!hasShed(current)` guard), and the fresh-project name was hardcoded to "Detached storage shed - Tennessee scenario". Fixed: create when the blueprint differs (except the shed case when a shed already exists), and use the template name for non-shed blueprints. Covered by the unseen-brief test.
2. **The auditor's standalone import broke under plain Node 24/26.** After adding a guillotine replay helper, the standalone `node BuildWorks-R4-Probes.mjs` probe failed with `ERR_MODULE_NOT_FOUND` because Node's ESM resolver does not resolve extension-less TypeScript imports. The auditor now contains its own dependency-free replay of the sheet cut plan (no runtime imports) and runs under plain Node again; the frozen probe passes.

## 3. Auditor blind spots: before and after

Probe driver: read-only `BuildWorks-R4-Probes.mjs` against the frozen original Round 3 workshop packet in `docs/round-4/frozen-round3/workshop-{fabrication-manifest.json,project.json,shopping.csv}`. Frozen originals are unchanged (tests assert the auditor is read-only).

| Result | Baseline Round 3 (`probe-baseline-round3.log`) | Final Round 4 (`probe-after-round4.log`) |
|---|---|---|
| Clean baseline | PASS 0 errors / 0 warnings | PASS 0 errors / 0 warnings |
| Mutations rejected | 12 of 20 | **20 of 20** |
| Previously accepted blind spots | 8 accepted with no warnings | **all 8 rejected** |

Final probe lines: `baseline PASS 0 errors 0 warnings`; every other case `REJECT` with 1-27 errors (exact lines in `docs/round-4/probe-after-round4.log`). The eight former blind spots and the specific diagnostics covered by portable tests (`tests/round4.test.ts`, no thrown-exception or fixture-mismatch detection):

| Formerly accepted mutation | Final result | Exact code(s) and scope in `tests/round4.test.ts` |
|---|---|---|
| `noStockCapacity` | REJECT | `STOCK_CAPACITY` (error; stock ID, e.g. `inv_1_lpg8#1`) |
| `zeroUsed` | REJECT | `STOCK_USAGE_CONTRADICTION` (error; stock ID; cut count vs zero usage) |
| `duplicatePhysicalCopy` | REJECT | `DUPLICATE_PHYSICAL_COPY` (error; both physical stock copies; canonical parent + copy index resolved independently) |
| `wrongOrder` (negative sheet order) | REJECT | `CUT_ORDER_INVALID` (error; unit ID + stock ID) |
| `repeatedSheetOrder` | REJECT | `CUT_ORDER_DUPLICATE` (error; multi-piece sheet stock ID; order >= 1 sequential) |
| `cyclicSteps` | REJECT | `CYCLIC_DEPENDENCY` (error; step ID; self, 2-node and 3-node cycles tested; missing prerequisites stay `MISSING_DEPENDENCY`) |
| `missingInstallation` | REJECT | `MISSING_INSTALLATION_UNITS` (error; step ID; reported count of omitted units; also `INSTALLATION_UNIT_MISMATCH` / `UNASSIGNED_INSTALLATION_UNIT` for wrong/unknown units) |
| `skidMoved` (+1,000 in) | REJECT | `SOLID_OUTSIDE_SPACE` and `SPATIAL_DISCONNECTED` (errors; solid/part IDs at the moved skid; connected control members unchanged) |

All 12 prior rejection cases remain rejected (incompatible width, wrong sheet thickness, negative linear position, wrong linear length, duplicate local label, shortened skid section, missing flashing, no shopping rows, wrong hardware price, wrong project, duplicate stock, negative linear order). Legitimate counterexamples pass: distinct copies of one inventory lot, one sheet split into several cuts, spare hardware units from pack rounding, unused non-installed offcuts, and a legitimately translated whole assembly (moved within the space). Native v2 cases test equivalent mutations plus stale `shopping.csv` binding (`STALE_SHOPPING_FILE`), unknown future packet version (`PACKET_VERSION_UNSUPPORTED`, no silent pass/fail), removed support from every manifest list (`MISSING_REQUIRED_OBLIGATION` with `shed.floor-skids` scope), installation-graph cases, spatial translation and a moved assembly control.

### New independent checks in `src/audit/fabricationAudit.ts`

- Format version handling: **v1 legacy packets still verify** (frozen Round 3 packet passes with 0 errors/0 warnings); **v2** is written by this build; any other version returns `PACKET_VERSION_UNSUPPORTED` only.
- Physical supply reconstructed from frozen stock copies: capacity/range (`STOCK_CAPACITY`, `STOCK_USAGE_RANGE`), usage accounting (`STOCK_USAGE_CONTRADICTION`), canonical copy identity (`DUPLICATE_PHYSICAL_COPY`), duplicate IDs (`STOCK_ID_DUPLICATE`).
- Cut geometry/order: `CUT_ORDER_INVALID`, `CUT_ORDER_DUPLICATE`, `CUT_ORDER_GAP`, `CUT_DIMENSION_MISMATCH`, plus existing stock compatibility, linear/sheet kerf fit and overlap checks.
- Installation graph: `CYCLIC_DEPENDENCY`, `MISSING_DEPENDENCY`, `MISSING_INSTALLATION_UNITS`, `INSTALLATION_UNIT_MISMATCH`, `UNASSIGNED_INSTALLATION_UNIT`, alongside hardware and step reconciliation.
- Geometry/spatial: `SOLID_OUTSIDE_SPACE` and contact-graph `SPATIAL_DISCONNECTED`, with a whole-assembly translation control.
- Project-derived obligations: `MISSING_REQUIRED_OBLIGATION` (independent of project config; removing a required component from every manifest list is still detected).
- Stale file binding (v2): `shoppingCsvFingerprint` in the manifest is checked against the supplied `shopping.csv` (`STALE_SHOPPING_FILE`); project fingerprint/revision binding stays enforced.
- Material qualification: `QUALIFICATION_EVIDENCE_MISSING` (warning for non-blocking missing evidence, error when blocking), `MATERIAL_QUALIFICATION_FAILED` (error for a dimensionally correct but ineligible assigned stock), and `PACKET_REVISION`/contradiction checks.
- v2 physical sheet cut plan (`sheetCutPlans`): independent replay of every full-straight-cut sequence (`CUT_SEQUENCE_INVALID`), units/pieces coverage and order (`CUT_SEQUENCE_MISMATCH`), missing plan (`CUT_SEQUENCE_MISSING`), duplicated/unknown stock (`CUT_SEQUENCE_DUPLICATE` / `CUT_SEQUENCE_UNKNOWN_STOCK`), and warning `CUT_SEQUENCE_NOT_GUILLOTINE` when the layout is genuinely interlocked.
- v1 packets carry no `sheetCutPlans`, so that check is skipped for legacy packets; the check list (`checked`) reports what actually ran (`cuts.guillotine-sequence`, `steps.installation-graph`, `steps.unit-installation`, `obligations.project-derived`, `spatial.room-bounds`, `spatial.assembly-connectivity`, `material.qualification`, `files.shopping-csv-fingerprint`, etc., 27 checks on v2).

## 4. Material qualification from intended use, member and sourced product

`src/engine/stockCompatibility.ts` now derives requirements and classifies each demand as `verified`, `incomplete` (missing blocking evidence), `incomplete` with non-blocking evidence, or `not-required`. Each derived field records its basis (`explicit`, `material-name-encoding`, `member-use`, etc.) and whether it blocks.

- Treated lumber material/name derives treatment (`pressure-treated`) and ground-contact member/use derives `ground-contact` + exterior exposure. Above-ground treated 4×4 stock is rejected for ground-contact skids and an eligible product is bought instead; the dimensionally identical above-ground stock stays unused.
- Cedar material/name derives species `cedar` + exterior exposure. Plywood-exterior/OSB derive exterior exposure. Grade-dependent uses (e.g. roof rafter `#2`) require the grade; a `stud` grade fails/blocks. OSB structural sheathing records span-rating grade as a **non-blocking** missing-evidence requirement unless the explicit grade blocks; a placeholder text such as "confirm span rating" is **not** treated as verified.
- Nonstructural parts (e.g. interior MDF cabinet shelf) mark grade/treatment/exposure/species/strength axis as `not-required`; no property is invented and not every field is required for every part.
- Derived blocking requirements are enforced in the allocator **before** compatibility/scoring and before stock selection. Qualification propagates into inventory bins, demands, assigned stock and the v2 manifest (`demand.qualification`, `assignedStockId`, effective stock fields, `qualificationSummary`), and the independent auditor recomputes it from the manifest/project.

Seed projects now show only non-blocking evidence gaps: shed/workshop/physical-wall packets report 16 `QUALIFICATION_EVIDENCE_MISSING` warnings (OSB span-rating grade not stated by supplied stock) and 0 errors; tampering an assigned ground-contact skid stock to `above-ground` produces `MATERIAL_QUALIFICATION_FAILED` with the exact unit/stock ID.

## 5. Geometry-derived physical envelope (no defect switches)

`evaluatePhysicalEnvelope` in `src/engine/envelope.ts` derives findings from explicit rectangles: walls, openings, insulation pieces, drainage/weep obstructions, air-barrier penetrations, lap courses and eave passages. `EnvelopeConfig.physical` is additive; the existing scenario defect switches stay for test fixtures only and are labeled scenario-only in the UI/exports. The physical evaluator is wired into `evaluateEnvelope`:

- Wall area arithmetic: gross, intentional opening area (excluded from net), net area, installed piece coverage computed on an exact grid, missing gap rectangles, coverage %.
- Findings: `envelope.insulation-gap`, `envelope.blocked-drain` (obstruction band width/area), `envelope.air-layer-discontinuity` (unsealed penetration areas/positions; sealed penetrations and intentional window/door openings excluded, product sealing still unverified), `envelope.reverse-lap`, `envelope.lap-short`, `envelope.pinched-vent-path`, `envelope.closed-vent-path`, `envelope.window-opening-obligations` (unsupported review obligations: framing header/king/jack/cripple/sill and weatherproofing head flashing/sill pan/WRB integration).
- Every finding carries source/evidence class: **inferred** (geometry), **unsupported** (product/site/code obligation), or input; messages include measured areas/positions; UI badges show source; exported manifest/report/plan SVG/3D overlays carry the same findings and overlays (`data-envelope-overlay`, `data-envelope-kind`).
- Visual paths: wall-elevation SVG in Water & Heat, overlays in 3D viewport (transparent boxes, never collision or purchase inputs), overlays in the 2D Plan SVG and the exported `plan.svg`; route steps for roof/wall/air barrier reflect physical findings even with every preset defect flag off.
- `setEnvelopePhysical` operation (validated typed operation) updates the physical model. Tests vary gap coverage (1152 → 576 → 0 sq in), move the real obstruction out of the weep band, raise it above the band, seal the penetration, reverse/correct lap order, vary eave blockage (46/48 → 48/48 → closed), and confirm unaffected Wall B stays clean. Intentional openings remain excluded and do not appear as air gaps. No hydraulic, condensation or watertightness simulation is claimed.

## 6. In-app audit, corrected-revision preview and workspace

- **Audit panel** (mode bar "Audit", plus tabs): `GET /api/projects/:id/audit` builds and audits the live committed packet without mutating it. It shows readiness text ("Quantities and links reconcile… not an approval"), five packet categories (packet integrity/binding, material compatibility & qualification, cut feasibility & stock conservation, installation & hardware, spatial fit & contacts) plus an explicit **NOT ESTABLISHED** card for code, engineering & physical simulation. It lists every check exercised, unsupported limits, category status/counts, and findings. Clicking a finding selects its exact cut unit/part (and opens Inspector), shows the measured discrepancy, affected IDs and linked stock/step, and offers **Preview corrected revision**. Where no correction can be safely generated (e.g. qualification evidence), the server returns a precise refusal ("The packet cannot invent a grade, span rating or treatment…") and nothing is committed. Where a known accessory/obligation correction exists, the preview returns a non-committing operation preview (existing preview/commit flow; frozen packets and purchases stay intact).
- **Workspace simplification**: only the active task mode is emphasized; entering Floor Layout no longer leaves Design highlighted; mode buttons carry `aria`/active state; topbar price shows **"Est. $…"** and explicit unpriced count (no false checkout certainty); minimap auto-collapses when Fit All already shows everything and appears automatically on zoom (or can be pinned); Floor Layout ↔ 3D split is resizable by a draggable separator with persisted percentage; inspector and sidebar remain collapsible.
- **Print/phone**: `Cut list` exposes links and export bundle includes `cut-labels.html` (one print label per cut unit: stable unit ID, finished size, material, stock copy, cut ops, retained edges, linked step, checkbox line), `cut-workflow.html` (mobile viewport, per-stock physical guillotine cut order + tap-to-tick checklist in local browser storage only, explicitly not the journal) and `floor-layout/tiled` (`floor-layout-tiled.html`: the single true-scale master floor layout cropped into overlapping letter pages with row/column/page index and scale warning). The full single-page SVG/PNG/PDF export remains.
- **Audit at 1366×768**: Audit panel has no horizontal page overflow (measured 0 px); screenshots `docs/screenshots/54`–`58`.

## 7. Physical sheet cutting order (guillotine) and offcut carry

- `src/engine/cutSequence.ts` derives a full-straight-cut plan from actual placement rectangles, separate from allocator cut `#` order: split cuts across the remaining piece, trim cuts to finished size, kerf band removed on each cut, retained factory edges only where a piece touches the stock edge, waste/offcut strips listed as not reusable until measured/salvaged. `verifyGuillotinePlan` independently replays each cut against active remaining pieces; tampering (dropping a step, moving a cut, swapping order) fails.
- If the allocator placement is interlocked, the planner searches a guillotine-cuttable arrangement of the same pieces on the same stock (respecting grain-locked orientation); where found it is adopted and marked "re-arranged to cuttable layout" (workbench 2 sheets, garage-workshop 3 sheets). Unresolvable sheets (workbench 1, garage-workshop 1) are reported with `CUT_SEQUENCE_NOT_GUILLOTINE` / visible warning and blocking piece IDs; the pinwheel 6×6 fixture (5 rectangles tiling a square, no full straight first cut) proves the rejection and finds a verified alternative with rotation. In the cut list, guillotine steps are numbered separately with fence position, kerf, region before/after and notes; the BOM bin card shows the plan and flags non-producible placements. `fabrication-manifest.json` v2 carries `sheetCutPlans`; report.md has a separate "Physical sheet cutting order" section and the independent auditor replays it.
- **Recovered offcut carry across projects**: physical journal salvaged offcuts are global single-copy assets (`originProjectId`). A real short cut was recorded in project A, salvaged as a 70 in offcut, then offered in project B's recovery plan as "(carried from another project)"; accepting it appends a `recover` event in B referencing A's offcut. A's ledger shows `remainingQty 0` and `consumedBy` B's event; B cannot reuse it; a control project C no longer sees it; after reopening the Store from disk (restart) all of this persists. See `tests/round4.test.ts` (uses `Store.forkProject` and a second `Store` on the same data dir).

## 8. Unseen rolling-workbench brief, variation and local simulated provider

No live provider API key exists on this machine (detected by presence only; no key value is printed). The live natural-language model path was therefore **not** run and is not claimed. What was exercised:

- **Real in-app tool path via the existing limited local keyword parser** (labeled as such; not an AI model): the exact Round 4 prompt creates/opens `garage.rolling-totes` at rev 2. It captures hard constraint `finished-height-fixed = 36.5 in` (placeholder because the prompt gives no number; recorded as open unknown), owned tools exactly `circular-saw` + `drill-driver`, and applies the closest supported model: `bayLayout TD` (uniform 24×18×15 in tote placeholder bay 3 across × 2 high + drawer bank), replaceable hardboard top, 4.5 in owned casters, width 93 (fits within 96 in sheet length; no unmakeable parts). Unsupported requirements are preserved visibly as open unknowns: sloping garage floor, short wall return, six mismatched lidded bins, removable tool insert, hinged side wing, drawer concealed behind a door, finished-height measurement, and biggest-bin removal with the car parked ("NOT ESTABLISHED"). Analysis shows the real conflict: `bay.tote-fit` error at the fixed 36.5 in placeholder height (totes need more clear height) and 2 warnings (worktop deflection warning; missing tools incl. table saw). Out-of-pocket/material cost is unchanged by borrowing a saw; the tool report lists missing tools and 16 outsourced rip parts under circular-saw-only, which a borrowed table/track saw converts to in-house rips; no live rental price or fabricated dollar saving. Verbatim reply and analysis: `docs/round-4/examples/bench-unseen-brief.md` / `-project.json`.
- **Held-back variation run after development**: five mismatched bins about 20×14×10 in, fixed height 46 in, track saw mention. Parser picks up the 46 in fixed constraint (no placeholder-height unknown), 5 bins, 20×14×10 placeholder, width 84; at 46 in the placeholder tote bay passes (`bay.tote-fit` reported as fit, no error), analysis 0 errors / 2 warnings; changing height to 47 later leaves the fixed-height constraint value intact (visible for the user to resolve). Reply/analysis: `docs/round-4/examples/bench-variation.md` / `-project.json`.
- **Local simulated (mock) OpenAI-compatible provider tests** (`tests/round4.test.ts`, labelled LOCAL SIMULATED): a loopback HTTP mock drives the real `handleChatMessage` → `runProviderAgent` tool loop: `get_project_state` tool call → `apply_operations` with typed `setNotes` operation committed as a new revision → final assistant content; tool results are sent back with matching `tool_call_id`s; usage aggregated; key value never exposed in status/chat. Malformed JSON tool arguments → executor rejects, trace `ok:false`, no revision change; non-JSON response → explicit "Live provider request failed … no silent fallback occurred" with no local-parser fallback; HTTP 401 body with `sk-…` token masked to `sk-***` and never stored; repeated tool calls stop at round limit with explicit error/trace; slow server aborts at configurable timeout (`Request timed out.`); missing key and disabled flags make no network call. These tests prove error/tool-loop plumbing only, not live model quality.

## 9. Verification actually run (final tree)

| Check | Result | Evidence |
|---|---|---|
| `npm run build` (`tsc -b` + Vite) | **PASS** (chunk-size warning only) | terminal |
| `npm test` (Vitest, 7 files) | **PASS 86/86** (`engine` 16, `acceptance` 8, `v2` 10, `round2` 17, `round22` 7, `round3` 12, `round4` 16) | terminal / tests |
| `npm run acceptance` | **PASS 21/21**; example bundle 20 files + ZIP | `docs/evidence/acceptance-latest.md/.json`, `docs/examples/shed-tennessee-accepted/` |
| Probes against frozen v1 packet | baseline PASS 0/0; **20/20 mutations REJECT**; 12 prior cases retained | `docs/round-4/probe-baseline-round3.log`, `docs/round-4/probe-after-round4.log` |
| Native v2 independent audit, all 12 seeded projects | **0 errors** on every project; warnings only: 16 OSB span-rating evidence on shed/workshop/physical example, 1 `CUT_SEQUENCE_NOT_GUILLOTINE` on workbench, 1 on garage-workshop | `tests/round4.test.ts`, CLI audit on example |
| `npm run audit:fabrication -- docs/round-4/examples/physical-wall-repaired-r2` | PASS 0 errors, 16 warnings; sheet cut plans replayed | `docs/round-4/examples/physical-wall-repaired-r2-audit.json` |
| Browser smoke Round 4 (clean isolated data, port 8799) | **PASS 26/26**, zero console/page errors; 1366×768 overflow 0 | `docs/evidence/ui-smoke-round4.log/.json`, screenshots `54`–`58` |
| Regression browser suites (fresh isolated data): `smoke-ui` / `smoke-round22` / `smoke-round3` | **PASS 53/53 / 41/41 / 49/49**, zero errors | `docs/evidence/` logs/JSON |
| Live migration/restore on private copy + live restart | see section 10 | `docs/round-4/live-migration.log` (private copy checks; live data remains ignored) |

Notes: `smoke-round3.mjs` had one expectation updated because the minimap now auto-collapses on Fit All (new Round 4 behavior) - it checks the auto-collapsed state instead of requiring a permanently visible minimap. The old seeded count expectation was updated from 11 to 12 (new physical example). No product behavior was weakened to make a smoke pass.

## 10. Live installation, backup/recovery and what you can trust

Live backup before Round 4 migration: `docs/round-2/backups/buildworks-before-live-r4.json` (ignored/not published; contains private local state). A private-copy test opened this backup in a separate Store, verified 12 projects after migration with accepted shed still rev 11, workshop rev 2, one new physical-wall example, and reopening produced no duplicate. The live server was then restarted on the Round 4 build; live UI shows the physical-wall example selectable with rev 1 diagnosed and rev 2 repaired, links the model and overlays in Floor Layout/3D/Plan, Water & Heat diagnostics, Audit tab, and Cut list guillotine/print links. `data/buildworks.json` remains ignored and private.

**What you can trust now**

- Packet arithmetic, stock copy identity/use, kerf/fit geometry, unit↔solid links, installation prerequisites/unit coverage, spatial room/contact checks, project obligations, stale file binding, and physical straight-cut replay are independently checked and tamper-tested. A clean audit means these internal checks reconcile with the frozen manifest - **not** construction approval.
- Material/use qualification is explicit and conservative: verified, missing-but-non-blocking, missing-and-blocking or not-required. Unknown grade/span rating/evidence is never promoted to verified.
- Geometry-derived envelope findings report measured areas/positions from the rectangles you supply; editing/moving the real geometry changes/resolves them. Window framing/weatherproofing, code, site loads, moisture/condensation/watertightness, live prices/stock and engineering remain outside what this build establishes.

## 11. Genuine unresolved issues / limits

- No live AI provider key; live natural-language model quality/round-trip untested. Only local parser + local simulated provider tests ran.
- No live retailer stock/pricing/availability; envelope and new item prices remain sample estimates; no live rental price for the saw comparison.
- Sloping floor, wall return, mismatched bins, removable tool insert, hinged wing, drawer-behind-door, real manufacturer hinge/slide kinematics/drilling/tool access and window framing/flashing 3D solids are **not generated**; the rolling-workbench variation preserves them as open unknowns and only applies a uniform placeholder bay + drawer bank. Biggest-bin removal with car parked is not established.
- Two seeded sheet allocations (workbench sheet #2, garage-workshop purchased sheet #2) have no same-sheet guillotine arrangement; users must move a piece to another sheet or re-arrange manually. No automatic cross-sheet reallocation is offered.
- Corrected-revision preview is implemented only for known accessory/obligation additions; qualification/stock evidence gaps, wrong stock IDs, counts and graph cycles return explicit unsupported messages instead of auto-fixing. The action remains preview-only until committed.
- Exact site jurisdiction/code edition/amendments, permit/zoning, sealed engineering, wind/seismic/uplift, deck DCA 6, CMU/ICF wall systems, assembly-level reach/tool clearance, live store basket optimization, full WCAG audit/125% zoom/touch drag and staging-floor card rearrangement remain unresolved/unsupported. Phone cut workflow is a local browser checklist, not a synced app workflow or offline PWA.
- The tiled floor layout crops the master SVG into pages with overlap; it is a print convenience, not a substitute for the true-scale single-page master. Labels are plain text with checkboxes, not barcodes/QR.

## 12. Exact commands to reproduce

```powershell
# from the repo root (round-4 branch)
npm run build
npm test
npm run acceptance
node "C:\Users\Owner\AppData\Local\Temp\opencode\r4-probes\BuildWorks-R4-Probes.mjs" "docs/round-4/frozen-round3" "src/audit/fabricationAudit.ts"
npm run audit:fabrication -- "docs/round-4/examples/physical-wall-repaired-r2"

# isolated browser suites (use separate data/port, never live 8787)
$dir = "$env:TEMP\opencode\bw-r4-test"
New-Item -ItemType Directory -Force -Path "$dir\data", "$dir\exports" | Out-Null
$env:PORT = '8799'; $env:BUILDWORKS_DATA_DIR = "$dir\data"; $env:BUILDWORKS_EXPORTS_DIR = "$dir\exports"
npx tsx src/server/index.ts
# in another terminal (Chromium copy used here via BUILDWORKS_CHROME):
$env:BUILDWORKS_CHROME = '<path-to-Chromium-or-Chrome>/chrome.exe'
node scripts/smoke-round4.mjs http://127.0.0.1:8799      # 26/26 on fresh data
node scripts/smoke-ui.mjs http://127.0.0.1:8799         # 53/53
node scripts/smoke-round22.mjs http://127.0.0.1:8799    # 41/41
node scripts/smoke-round3.mjs http://127.0.0.1:8799     # 49/49
```

## 13. Checkpoint / resume notes

- Branch `round-4` is local only; do not push/merge without explicit permission. `round-3` remote remains `02eabca`; local `round-3` has the extra UI flow-bar fix `5b11ac8` which `round-4` includes.
- Frozen original v1 packet: `docs/round-4/frozen-round3/` (keep byte-identical; add `.gitattributes` if cloning across autocrlf platforms). Probe outputs: `docs/round-4/probe-{baseline-round3,after-round4}.log`.
- Evidence/examples: `docs/round-4/examples/` (physical-wall repaired bundle + ZIP + audits; bench brief/variation markdown + project JSON), `docs/evidence/ui-smoke-round4.*`, `docs/evidence/acceptance-latest.*`, screenshots `docs/screenshots/54-physical-wall-floor-split.png`, `55-physical-wall-repaired-panel.png`, `56-in-app-audit-panel.png`, `57-audit-panel-1366x768.png`, `58-guillotine-cut-order-cutlist.png`.
- Seeded example migration is idempotent via `seededExamples` key `envelope.physical-wall`; existing projects/user data untouched by tests.
- Next safe increments if continuing: auto cross-sheet guillotine reallocation for remaining interlocked sheets; generated real geometry/hardware for the rolling-bench unsupported items (insert tray, hinged wing, door-hidden drawer, mismatched bin shelves); corrected-revision previews for more issue classes with cost/cut diff; live provider qualification when an authorized key exists; deck/window/CMU/ICF engines with official source verification.
