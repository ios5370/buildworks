# Round 3 reproducible fixtures, commands and recovery notes

Date: 2026-12-27. Paths relative to `C:\Users\Owner\Desktop\BuildWorks` unless absolute.

## 1. Isolated test data and server

Never run the browser suites against the live data on 8787. Use a temp data dir and port 8799:

```powershell
$dir = "$env:TEMP\bw-r3-test"
if (Test-Path $dir) { Remove-Item $dir -Recurse -Force }
New-Item -ItemType Directory -Force -Path "$dir\data", "$dir\exports" | Out-Null
$env:PORT = '8799'
$env:BUILDWORKS_DATA_DIR = "$dir\data"
$env:BUILDWORKS_EXPORTS_DIR = "$dir\exports"
Start-Process powershell -ArgumentList '-NoProfile','-Command',"`$env:PORT='8799'; `$env:BUILDWORKS_DATA_DIR='$dir\data'; `$env:BUILDWORKS_EXPORTS_DIR='$dir\exports'; Set-Location 'C:\Users\Owner\Desktop\BuildWorks'; npx tsx src/server/index.ts *> '$dir\server.log'" -WindowStyle Hidden
# wait for http://127.0.0.1:8799/api/health, then from the repo root:
node scripts/smoke-ui.mjs http://127.0.0.1:8799
node scripts/smoke-round22.mjs http://127.0.0.1:8799
node scripts/smoke-round3.mjs http://127.0.0.1:8799
```

Browser executable default: `C:/Users/Owner/AppData/Local/Temp/opencode/chromium159copy/chrome.exe` (override `BUILDWORKS_CHROME`). Smoke scripts write screenshots to `docs/screenshots/` and results to `docs/evidence/`; they intentionally mutate the isolated data only. The clean-data sequence used for the final numbers was UI smoke → Round 2.2 smoke → Round 3 smoke, producing **53/53**, **41/41**, **49/49**.

The test server must be stopped after qualification (`Stop-Process -Id (Get-NetTCPConnection -LocalPort 8799 -State Listen).OwningProcess -Force` or `scripts/stop.ps1` which stops any BuildWorks port 8787–8805!).

## 2. Automated verification

```powershell
npm run build          # tsc -b + vite; passes (chunk-size warning only)
npm test               # 70/70 across 6 files
npm run acceptance     # 21/21; rewrites docs/examples/shed-tennessee-accepted/ (17 files + zip) and docs/evidence/acceptance-latest.*
npm run audit:fabrication -- exports\<export-folder> [--json out.json]
```

## 3. Regression fixtures in `tests/round3.test.ts` (12 tests)

1. **Stock compatibility:** 96 in 4x4 vs only 2x4 × 120 inventory; reverse size; identical length differing section/grade/treatment/species; matching graded stock wins; open purchase bin not reused for incompatible later part in both input orders; first-purchase supplied dimensions; imported remnant provenance; explicit resaw with tool/kerf/loss.
2. **Stock conservation:** one sheet qty1 produces two pieces = one bin/one copy/no purchase; qty2 sheet leaves one unused; one board qty2 with two 36 in cuts uses one copy, leftover 23.75 in, afterQty 1; two 48 in pieces rejected from one 96 in board with kerf; zero-part scene; unused copies do not appear in BOM.
3. **Frozen shed recalculation:** skids 0 stock/3 purchase; 2x4 × 120 untouched; 4x4 × 96 untouched; rejected-stock reasons in report; usage/remaining reconcile to used bins; 14 rafters / 56 provisional nails; 1x2 door trim geometry/length match; glue demand; report notes.
4. **Manifest + auditor:** typed manifest, bundle includes `fabrication-manifest.json` and `floor-layout.svg`, CLI exits 0 on exported packet and 1 on tampered packet; auditor does not mutate manifest.
5. **Tamper matrix:** section width; sheet thickness; wrong stock ID; swapped worktop siblings; false ambiguous link; impossible kerf; step hardware removal; unreferenced added hardware line; missing drip edge (derived and listed); missing flashing roll; summary count; shopping.csv pack count; project fingerprint; revision mismatch.
6. **Individual worktop units:** worktop qty 2 → two distinct solids; unit #1/#2 map to distinct solid ids; BOM uses `itemId`; manifest links agree; ambiguous synthetic part (qty 3, one solid) is flagged ambiguous and never guessed.
7. **Floor Layout engine:** every used stock copy and cut unit exactly once; sheet/board dims; separation of unscaled strip; package counts; unused household inventory separate; no measured overlaps; staging 96×120 fails vs 1000×1200 fits; standalone SVG single root, revision, legend, NOT TO SCALE, stock outlines, units, no NaN/undefined; deterministic rebuild.
8. **Layer tree:** every solid exactly once in all four group-bys; roof finish group hides exactly its solids; opacity mapping; visual state leaves analysis/totals/issues identical; analytic envelope rows present without solids.
9. **Workshop envelope:** unchanged baseline shed has no envelope; parallel-path formula independently recomputed; whole R < clear-cavity R; seeded 5 defects produce specific issues; routes fail/unresolved with unknown exits; envelope purchases/synthetic step; repair one defect removes only its issue + raises R while others remain; repair all leaves warnings/unknowns; Present=false WRB/insulation behavior; non-committing preview of 2 in wall EPS (R, purchase, +2.00 in opening/edge message); 1 in roof EPS; invalid layer edits rejected atomically.
10. **Planter/deck box:** three-mode comparison, free-draining no reservoir/no pond liner, retaining reservoir/wet load/liner/overflow items, clogged overflow error, leak-near-wood error, porous liner failure, self-watering reservoir/wick item/overflow check, deck box rain-shedding warning and retained-water block.
11. **Migration:** fresh store, simulated Round 2 workspace (no workshop example, shed rev 11, renamed user workbench rev 3) migrates once to 11 projects, preserves shed/user, seeds 5 active defects, reopening does not duplicate.

## 4. Backup and restore test (live data)

- Pre-Round-3 live backup (ignored by git): `docs/round-2/backups/buildworks-before-round3.json`.
- Pre-live-migration backup: `docs/round-2/backups/buildworks-before-live-r3.json` and temp copy `C:\Users\Owner\AppData\Local\Temp\opencode\buildworks-before-live-r3.json`.
- Private restore check: copied backup to a fresh temp data dir, opened with `new Store(tmpDir,{dataDir})`; observed 10 → 11 projects, shed stayed at rev 11, exactly one workshop example added, `seededExamples` contains `envelope.workshop`. Reopen did not add a duplicate.
- Live migration itself preserved all 10 prior projects and added the example once. The example was then repaired to revision 2 via typed operations.

## 5. Live resolved example and exported artifacts

- Project: **Intermittently heated workshop shed — water, air & insulation**, rev 2.
- Analysis: 0 errors, 14 warnings, 10 passes, checkout $3,185.70, 27 purchase lines, 91 cut units/cuts, 82 physical stock copies (13 shop-stock, 69 purchased), 67 unscaled package icons in the floor plan.
- Export folder: `exports/intermittently-heated-workshop-shed-water-air-insu-r2-20261227-175218/` (17 files incl. `floor-layout.svg`, `fabrication-manifest.json`; audit report added as `fabrication-audit.json`).
- Published example copies in `docs/round-3/examples/`: `workshop-master-floor-layout.{svg,png,pdf}`, `workshop-fabrication-manifest.json`, `workshop-fabrication-audit.json`, `workshop-project.json`, `workshop-report.md`, `workshop-shopping.csv`, `workshop-live-floor-layout.png`.
- Audit CLI result: PASS — 91 demand units, 91 cuts, 82 stock copies (13 inventory, 69 purchase), 22 hardware lines, 66 purchased packs, 0 errors, 0 warnings.

## 6. Screenshots (before/after and acceptance)

- Existing Round 1/2 screenshots `01…35` regenerated/retained by earlier suites; Round 3 overwrote `04…35` on clean data with the new outline/UI.
- New Round 3: `36-projects-with-round3-example.png`, `37-workshop-floor-split-3d.png`, `38-floor-piece-selected-linked.png`, `39-stock-outline-descendants.png`, `40-worktop-layer-2-selected.png`, `41-worktop-layer-floor-linked.png`, `42-layers-roof-finish-hidden.png`, `43-workshop-water-insulation.png`, `44-workshop-preview-thicker-insulation.png`, `45-planter-water-modes.png`, `46-deckbox-retained-water-blocked.png`, `47-buildup-detail-section.png`, `48-workshop-floor-1366x768.png`, `49-workshop-floor-1920x1080.png`, `50-workshop-floor-tablet-820.png`, `51-phone-workbench.png`.
- Failure screenshots `99-*` removed before commit.

## 7. Separating sample revision from user data

- `docs/examples/shed-tennessee-accepted/` is regenerated by `npm run acceptance` from the default 8×8 blueprint fixture (rev 5 in acceptance flow) and is not the user's live accepted shed (rev 11).
- The live user's shed rev 11, inventory, journal, saved library and revisions live only in `data/buildworks.json` (ignored, with backups under ignored docs/round-2/backups and temp). No private design data was committed.
