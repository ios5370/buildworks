# Round 4 fixtures and evidence map

Date: 2026-12-27. All URLs/tokens below are local to this checkout; no private data is included.

## Frozen legacy packet (v1)

`docs/round-4/frozen-round3/`:
- `workshop-fabrication-manifest.json` (manifest `version: 1`, 91 demand units / 91 cuts / 82 physical stock copies / 22 hardware lines / 6 accessories, fingerprinted rev 2 workshop example)
- `workshop-project.json`
- `workshop-shopping.csv`

This packet is the same original Round 3 workshop export used by the read-only probe (original naming convention preserved). Tests assert the auditor does not mutate it. On the final tree it verifies with **0 errors / 0 warnings** (legacy v1 support retained). Do not regenerate or overwrite these files.

## Read-only mutation probe

Driver: `C:\Users\Owner\AppData\Local\Temp\opencode\r4-probes\BuildWorks-R4-Probes.mjs` (copy of `BuildWorks-R4-Probes.txt`; outside repo, read-only probe). Run from repo root with plain Node (tested Node v26.13.1):

```powershell
node "C:\Users\Owner\AppData\Local\Temp\opencode\r4-probes\BuildWorks-R4-Probes.mjs" "docs/round-4/frozen-round3" "src/audit/fabricationAudit.ts"
```

Logs:
- `docs/round-4/probe-baseline-round3.log` — reproduced on Round 3 auditor before Round 4 edits: baseline PASS 0/0; 12 mutations REJECT, 8 accepted PASS (`duplicatePhysicalCopy`, `repeatedSheetOrder`, `zeroUsed`, `wrongOrder`, `skidMoved`, `cyclicSteps`, `missingInstallation`, `noStockCapacity`).
- `docs/round-4/probe-after-round4.log` — final auditor: baseline PASS 0/0; **all 20 mutations REJECT** (8 former blind spots now specific errors).

Portable tests (`tests/round4.test.ts`) assert exact codes, scope/affected IDs and neighboring controls for these mutations instead of relying on probe log text.

## Native v2 fixtures

- **Shed with workshop envelope** (`applyEnvelopePreset: shed-intermittent-workshop` on `shed.gable`): v2 manifest has `version: 2`, `sheetCutPlans`, `qualificationSummary`, `shoppingCsvFingerprint`, effective stock fields, demand qualification/assigned stock, geometry component/root/weight/layer fields. Native audit: 0 errors, 16 `QUALIFICATION_EVIDENCE_MISSING` warnings (OSB span-rating grade not stated), 27 checks.
- **Tamper cases in tests**: above-ground treated stock assigned to ground-contact skid → `MATERIAL_QUALIFICATION_FAILED` with unit/stock ID; stale `shopping.csv` → `STALE_SHOPPING_FILE`; removed floor-skid obligations from all manifest lists → `MISSING_REQUIRED_OBLIGATION` (`shed.floor-skids`); tampered `sheetCutPlans` (drop step / fake feasible) → `CUT_SEQUENCE_INVALID`.
- **Seeded projects** (`Store` fresh, 12 projects): all 0 audit errors. Warnings: workbench 1 `CUT_SEQUENCE_NOT_GUILLOTINE`, garage-workshop 1 `CUT_SEQUENCE_NOT_GUILLOTINE`, shed/workshop/physical-wall 16 `QUALIFICATION_EVIDENCE_MISSING` each.

## Geometry-derived physical envelope example (seeded live + tests)

`createPhysicalEnvelopeExample` in `src/server/store.ts` creates **Workshop wall — physical envelope diagnosis & repair** (blueprint `shed.gable`, seeded key `envelope.physical-wall`):
- rev 1 snapshot label: "Diagnosed physical defect geometry (preset defect flags off)" — all preset defect flags inactive; physical model: Wall A (120 × 96 in) with 36 × 48 in intentional window, insulation pieces covering 96 × 96 + 24 × 48 leaving 24 × 48 lower corner missing (1,152 sq in), trim obstruction 8 in into 0.5 in weep band, unsealed 2 × 2 in pipe penetration, roof underlayment lap lower-over-upper, West eave passage 48 in required with 14 in stuffed; Wall B (96 × 96 in) unaffected 100% coverage.
- rev 2 current: repaired geometry (corner piece added, obstruction moved clear, penetration sealed, roof lap corrected, eave obstruction moved clear) — 0 errors; only window-opening obligation warning physically.
- Analysis rev 1: `envelope.insulation-gap` (warning, inferred), `envelope.blocked-drain` (error, inferred), `envelope.air-layer-discontinuity` (warning, inferred), `envelope.reverse-lap` (error, inferred), `envelope.pinched-vent-path` (error, inferred), `envelope.window-opening-obligations` (warning, unsupported).
- Rev 2: only `envelope.window-opening-obligations` remains; sheet audit PASS 0 errors/16 warnings.
- UI: Water & Heat physical panel shows wall elevation SVGs with gap/opening/piece/obstruction/air-gap rectangles, metrics and findings source badges; 3D and Plan show overlays at the same coordinates; Floor Layout defaults to one active mode, auto-collapsed minimap and resizable 3D split.
- Example export: `docs/round-4/examples/physical-wall-repaired-r2/` (+ ZIP) with 20 files including `fabrication-manifest.json`, `floor-layout.svg`, `floor-layout-tiled.html`, `cut-labels.html`, `cut-workflow.html`, `report.md`, and `docs/round-4/examples/physical-wall-{diagnosed-r1,repaired-r2}-audit.json`.

## Physical sheet cutting fixtures (`tests/round4.test.ts`)

- **Pinwheel 6 × 6 in**: five rectangles A 4×2 at (0,0), B 2×4 at (4,0), C 4×2 at (2,4), D 2×4 at (0,2), E 2×2 at (2,2) tile the whole sheet; no full-length straight first cut avoids interiors. `planSheetGuillotine` → infeasible, blockers A–D (E is center); `findGuillotineArrangement` → verified alternative arrangement on the same sheet; verifier rejects dropped cut, moved cut and swapped cut order.
- **Kerf/grain fixture**: 48 × 96 in sheet with kerf 0.125, 24×72 grain-locked panel + two 21.75×31.25 shelves → alternative respects grain lock (`rotated: false` for the long panel), verified.
- **Real seeded sheets**: workbench 5 sheet bins (2 auto-rearranged, 1 blocked as allocated), garage-workshop 10 sheet bins (3 auto-rearranged, 1 blocked), shed variant 14/14 feasible, rolling-totes 7/7 feasible. Blocked workbench sheet (#2, 6 pieces incl. 24×72 top) and garage-workshop purchased sheet #2 (5 pieces) have no same-sheet slicing arrangement within search and are reported honestly.

## Cross-project offcut fixture

`tests/round4.test.ts`: Store temp data dir → project A shed + forked project B "Second shed — offcut recipient" + forked project C control. A: short-cut event for rafter `#1` at 58 in; salvage `offcut-shed-rafter-70` (70 in, payload sourceEventId = short event). B: short cut for rafter `#1` at 59 in; `planShortCutRecovery` with global journal offers `offcut:offcut-shed-rafter-70` (cost 0, carried-from-another-project label) as recommended. Accept via recover event in B referencing A's offcut. A ledger: remainingQty 0, consumedBy B event; B cannot reuse; C no longer offered. New `Store` on same dataDir after restart preserves consumption/origin/status (`recovered` for B's short unit).

## Local simulated provider fixture

Loopback `node:http` mock OpenAI-compatible server in `tests/round4.test.ts` (temporary `BUILDWORKS_API_KEY=mock-secret-key-not-live`, restored after each case):
- success: 3 responses (get_project_state tool call → apply_operations with `setNotes` → final message); verified typed operation committed as new revision, tool traces, usage aggregation, tool messages with matching tool_call_id, key not leaked in status/chat.
- malformed tool arguments (`{not valid json`) → executor gets `{}` and rejects, trace `apply_operations:false`, no revision change.
- non-JSON response → explicit failure, no local-parser fallback, revision unchanged.
- HTTP 401 with `sk-live-secret-123456` → masked `sk-***`, never stored.
- round limit (`maxRounds: 2`), timeout (`timeoutMs: 40` vs 400 ms delay), missing key, disabled config.

## Unseen brief fixtures

- `docs/round-4/examples/bench-unseen-brief.md` / `-project.json` — exact Round 4 prompt through `handleChatMessage` local parser on a fresh store: creates `garage.rolling-totes` rev 2 with `bayLayout: TD`, width 93, height 36.5 placeholder, 24×18×15 placeholder bay 3×2, tools `['circular-saw','drill-driver']`, hard constraint `finished-height-fixed = 36.5`, 8 open unknowns (`sloping-garage-floor`, `short-wall-return`, `mismatched-lidded-bins`, `removable-tool-insert`, `hinged-wing`, `drawer-behind-door`, `finished-height-value`, `biggest-bin-removal`); analysis 1 error `bay.tote-fit` (fixed placeholder height cannot fit 2 rows), 2 warnings (worktop deflection warning; missing tools incl. table-saw; 16 outsourced rip parts).
- `docs/round-4/examples/bench-variation.md` / `-project.json` — held-back variation (five mismatched bins 20×14×10, fixed height 46 in, track saw): `bayLayout TD`, width 84, height 46, constraint 46; no `finished-height-value` unknown, no `sloping-garage-floor`; tote bay passes at 46 in; 0 errors / 2 warnings.

## Browser and export evidence

- `scripts/smoke-round4.mjs` → `docs/evidence/ui-smoke-round4.log/.json`, screenshots `docs/screenshots/54-physical-wall-floor-split.png`, `55-physical-wall-repaired-panel.png`, `56-in-app-audit-panel.png`, `57-audit-panel-1366x768.png`, `58-guillotine-cut-order-cutlist.png`.
- Round 3 regression smokes: `scripts/smoke-ui.mjs` (53), `smoke-round22.mjs` (41), `smoke-round3.mjs` (49; minimap expectation updated for auto-collapse, seeded count updated 11→12). Run on a fresh isolated data dir; old logs/JSON remain under `docs/evidence/`.
- Acceptance: `docs/evidence/acceptance-latest.md/.json`; bundle 20 files + ZIP under `docs/examples/shed-tennessee-accepted/`.
- Live migration/restore: `docs/round-4/live-migration.log`; private backup ignored under `docs/round-2/backups/`.
