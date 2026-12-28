# BuildWorks acceptance evidence — 2026-12-28T11:04:40.631Z

**Host:** win32 10.0.19045 (x64) · Node v26.13.1 · Workspace path omitted for publication

**Result:** 21/21 acceptance checks passed. Automated Vitest: 244/244 tests passed.

| Result | Check | Detail |
|---|---|---|
| PASS | Automated Vitest suite (engine + acceptance + API/security) | 244/244 tests passed |
| PASS | Primary prompt → shed design + bounded search (local parser, no AI key) | rev 2; 61 evaluated; 10 feasible; best: 8 x 8 ft (96 x 96 in) gable roof, 96 in walls, framed floor, 2x6 joists, 2x4 rafters; cuts 10, rips 0, checkout $1396.85 |
| PASS | No zero-sheet-cut candidate exists in bounds; compromise is quantified, not silently accepted | At least 10 sheet part(s) must be field-cut (minimum 2 opening cutout part(s), 4 diagonal gable cut(s)) — e.g. 8 x 8 ft (96 x 96 in) gable roof, 96 in walls, framed floor, 2x6 joists, 2x4 rafters. |
| PASS | Jurisdiction, availability, engineering review and construction readiness are not auto-passed | code=unresolved, availability=unresolved, engineering=draft-for-review, construct=false |
| PASS | Follow-up: two feet longer, retain no-rip, show only what changed | rev 3; depth 96→120; 2 rip(s) flagged on 8x10 |
| PASS | Conversation undo/redo through revisions | undo → depth 96, redo → depth 120, rev 3 |
| PASS | Follow-up: ban every sheet cut → explicit infeasibility + relaxation (nothing silently relaxed) | 61 evaluated; 1 quantified relaxation(s): Would make 10 candidate(s) feasible; fewest sheet cuts = 10 sheet part(s) (e.g. 8 x 8 ft (96 x 96 in) gable roof, 96 in walls, framed floor, 2x6 joists, 2x4 rafters). |
| PASS | Explicitly accepted relaxation + best candidate → feasible 8×8, zero rips, zero errors | rev 5; 10 field-cut sheet parts (2 full-panel opening cutouts, 4 roof crosscuts, 4 gable diagonals); 8 intact full sheets; 0 rips; checkout $1396.85; sheet yield 94.2% |
| PASS | Inventory-aware procurement: shop stock used before purchases, cash savings reported | 20 purchase line(s); stock value used $227.46; cash saved $245.26 vs all-new $1642.10 |
| PASS | Tools status honestly flags missing non-saw tools without invalidating geometry | not marked owned: level, sawhorses, ladder, jigsaw, clamps, caulk-gun |
| PASS | Official TN source context present; local jurisdiction remains unresolved | Tennessee, municipality="" county="" jurisdictionResolved=false |
| PASS | Example export bundle written (folder + ZIP + drawing/cut-map/OBJ/CSV/report/portable checklist) | 26 files; 479.3 KB zip; docs\examples\shed-tennessee-accepted-13f4762a |
| PASS | Report contains draft banner, solver bounds/rejections, sources, limitations and unresolved review list | 189098 chars |
| PASS | CLI: projects --json lists seeded projects | 13 projects |
| PASS | CLI: create blueprint project | CLI Garage |
| PASS | CLI: chat with the same local parser/revision pipeline | rev 2; mode local-parser |
| PASS | CLI: validate exits 1 for the infeasible 8×10/no-rip revision but still emits JSON | exit 1; errors 1 |
| PASS | CLI: apply typed operations (add existing object) creates next revision | rev 2; changes: Added existing object "Water heater (50 gal)" (22 x 22 x 60 in) |
| PASS | CLI: export bundle + ZIP | 26 files |
| PASS | CLI: undo moves revision stack | Undid revision 2; restored revision 1 ("Initial blueprint"). |
| PASS | Provider key detection by presence only; live AI not claimed without key | no API key in environment → key-free local parser tested; live provider path not exercised |

## Evidence pointers

- Example accepted shed bundle: `docs/examples/shed-tennessee-accepted/` + `shed-tennessee-accepted.zip` (report.md, shopping-checklist.md, cutlist.csv, shopping.csv, cut-map.csv, drawings.html, print.html, plan.svg, cut-maps.svg, model.obj, project.json, analysis.json, README.txt).
- UI browser smoke log/JSON: `docs/evidence/ui-smoke-run.log`, `docs/evidence/ui-smoke-latest.json`; screenshots in `docs/screenshots/`.
- Provider key: not present in the qualification environment (presence-only check); live AI round-trip is explicitly untested. No live retailer stock was queried.
- Tennessee jurisdiction, site loads, permit/zoning, and sealed engineering remain unresolved by design and are flagged on every report/export.

## Key numbers from this run

- Shed search: 61 candidates evaluated; 10 feasible under hard no-rip/prefer-zero bounds; best: 8 x 8 ft (96 x 96 in) gable roof, 96 in walls, framed floor, 2x6 joists, 2x4 rafters; field-cut sheet parts 10; rips 0; checkout ~$1396.85.
- Accepted/exported revision: rev 5; 10 field-cut sheet parts (2 full-panel opening cutouts, 4 pure crosscuts, 4 diagonal gable blanks, 0 rips); 8 intact full panels; sheet yield 94.2%; linear yield 84.09%; parts 91; sheet regions 14; board regions 68.
- Procurement: purchase subtotal $1269.86; contingency $126.99; tax $0.00; estimated checkout $1396.85; stock value used $227.46; cash saved $245.26 vs all-new $1642.10; budget $1800.00.
- Independent cut-plan audit: PASS (0 error(s)).

## Reproduce

```
npm run build
npm test
npm run acceptance
# start the app, then on clean seeded data:
node scripts/smoke-ui.mjs
```
