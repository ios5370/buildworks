# Unseen garage brief (Round 4 prompt) — local parser demo

Mode: **local-parser** (limited local keyword parser - no live AI provider configured). This is NOT evidence of live natural-language model performance.

## Prompt

> I have a sloping garage floor, a short wall return and six mismatched lidded bins. Design a rolling workbench with a removable tool insert, a hinged wing on one side and a drawer behind a door on the other. Keep the finished height fixed. I have a circular saw and a drill. Show the simplest option and what I save borrowing a better saw. Can I remove the biggest bin with the car parked?

## Assistant reply (verbatim)

I heard the garage rolling-workbench variation and applied the closest supported model to a new/filled garage fixture. Unsupported requirements are preserved as OPEN UNKNOWNS rather than silently modeled:
- Finished height: held fixed at 36.5 in because no number was supplied - the fixture 36.5 in is a placeholder, not your measured height.
- Storage: 6 lidded bins. The generator only models ONE uniform tote/bin size per bay, so the T bay is a 3 across x 2 high PLACEHOLDER using 24 x 18 x 15 in assumed per bin. MISMATCHED real bins are not shown to fit until you measure each one.
- Layout: bayLayout TD = tote placeholder bay + drawer bank as the closest supported option. A hinged door with a drawer concealed BEHIND a door is NOT generated (open unknown), nor are the removable tool insert or the hinged wing.
- Sloping floor / short wall return: the fixture assumes a level 180 x 180 in bay and does not draw the wall return; both are open unknowns with the missing measurements.
- Validation stays honest: any tote-fit or deflection contradiction at the fixed height is left visible in the findings (the placeholder 2-high uniform bay may not fit at the placeholder height); nothing is shrunk or hidden silently.
- Tools recorded as owned: circular saw + drill only. Missing tools and rip/outsource needs appear in the tool report in the analysis. Borrowing a table saw or track saw adds in-house rip capability the circular saw lacks: material cost is unchanged; the direct saving is avoiding any outsourced panel-cut fee (shown when explicitly enabled) plus trips/time. No live rental price is assumed, so no dollar saving is invented.
- "Can I remove the biggest bin with the car parked?" - NOT ESTABLISHED. The parked-car envelope is in the fixture, but the biggest bin size, grip/lid and its withdrawal path are missing; measure them before relying on it.
- parsed locally with BuildWorks' limited keyword parser (no AI provider configured). The model is a planning fixture; review the open unknowns and validation findings.

**Recomputed result:** 1 error(s), 2 warning(s), 7 passing check(s). Purchase subtotal $154.48; estimated checkout $169.93; budget remaining $730.07.
**Current blockers (measured vs required):**
• Bay 1 (totes): 6 lidded totes do not fit: Bay 1 (totes) cannot hold 3 across x 2 high totes of 24 x 18 x 15 in with 3 in hand-grip clearance. Available interior 74.500 W x 25.875 H x 23.750 D in; shortfalls: clear height 25.875 < required 31.250 in (2 rows x 15 in + 1 shelf(s) x 0.75 in + 0.5 in top/bottom clearance). Totes are not shrunk. Remedies: raise the work surface (or remove the lower shelf / reallocate a row), put totes in an adjacent module, or cha

**What changed**
**Geometry & inputs**
• "Rolling Tote Workbench" width: 96 → 93 in
• "Rolling Tote Workbench" shelvesPerDoorBay: 1 → 0
• "Rolling Tote Workbench" doorOpenAngle: 100 → 95
• Solid count: 30 → 30; moving envelopes: 6 → 6
**Constraints & site**
• Added hard constraint "Finished height fixed" = 36.5
**Cost & material**
• Purchase subtotal: $154.48 → $154.48 (+$0.00)
• Estimated checkout (with contingency/tax): $169.93 → $169.93 (+$0.00)
• Parts: 27 → 27; sheets used/bought: 7 → 7; boards: 6 → 6; sheet yield 55.5% → 53.5%; stock savings $315.08 → $315.08
… (9 more diff line(s); use “show only what changed” for the full diff)

## Result summary

- Project: Rolling workbench for six lidded totes (garage.rolling-totes), revision 2
- Workbench params: {"width":93,"depth":26,"height":36.5,"frontOverhang":1.5,"sideOverhang":0.75,"bayLayout":"TD","drawersPerBank":1,"doorsPerBay":"1","hingeSide":"left","shelvesPerDoorBay":0,"binsPerBay":3,"doorOpenAngle":95,"caseMaterial":"plywood","frontMaterial":"plywood","frameNominal":"2x4","worktopMaterial":"plywood","worktopLayers":2,"includeLowerShelf":false,"replaceableTop":true,"casterType":"4.5in-owned","toteRows":2,"totesPerBay":3,"toteWidth":24,"toteDepth":18,"toteHeight":15,"toteHandleAllowance":3}
- Tools owned: circular-saw, drill-driver
- Fixed-height constraint: {"kind":"hard","key":"finished-height-fixed","label":"Finished height fixed","value":36.5,"unit":"in","source":"prompt","note":"Prompt says keep the finished height fixed but gives no number; fixture 36.5 in is held fixed until the measured height is supplied.","id":"c_31512d73"}

### Open unknowns (unsupported / missing inputs preserved)

- **Turning space at the doorway and along the route** — The assembled rolling bench passes the 36 x 80 in opening on paper, but you may not be able to turn it in the shop or aisle. Resolution: Measure doorway approach, corridor width and turning radius, or plan to carry modular bays/top through and assemble in place with a second person.
- **Actual garage layout, floor slope and obstructions** — Synthetic room, car and wall obstruction are used for the journey; real placement may differ. Resolution: Measure the garage, car envelope, door swing, outlet/heater locations and floor slope, then edit the space and existing objects.
- **Exact tote handle/lid geometry and loaded weight** — The 3 in grip allowance and 5 lb empty shell weight are planning assumptions; loaded totes add weight and hand space may differ. Resolution: Measure your totes and loaded weight; adjust tote dimensions and drawer/tote loads.
- **Exact local prices, pack sizes and stock** — Totals and package rounding can change between markets and weeks. Resolution: Confirm each shopping line at your selected store or update the catalog.
- **Finish / coating system** — Finish choice affects weather protection, maintenance and cost but not the structural geometry. Resolution: Select products compatible with the material and exposure before building.
- **Sloping garage floor - slope percent and direction** — A rolling workbench on casters on a sloped floor can roll, rock or sit out of level; shims, leveling feet/caster locks and a positive stop may be needed. The model assumes a level floor and does not simulate slope. Resolution: Measure floor slope percent and direction (and any drain/step); decide shims, caster locks or leveling feet, and anchor/stop the bench. Until then level-floor results are provisional.
- **Short wall return - length, height and position** — The wall return limits where the bench parks, door/wing swing and clamp overhang access; it is not drawn in the fixture. Resolution: Measure the return length, height and position along the garage wall, then add it as an existing object and re-check clearances and door/wing swing.
- **6 mismatched lidded bins - actual dimensions** — The workbench generator supports only one uniform bin/tote size per bay; mismatched bins will not fit the uniform placeholder T bay as a group unless measured and arranged (or custom shelves/bays are designed). Resolution: Measure every bin (W x D x H including lid lip, handle and any stacking), label them and state which goes where; the current T bay uses a single placeholder size 24 x 18 x 15 in and is NOT a fit claim for the real bins.
- **Removable tool insert - tray size, tools and removal clearance** — A lift-out tool insert/tray is not generated by the current workbench model; the replaceable hardboard top is not the same feature. Resolution: Specify insert footprint/depth, which tools it holds, lift-out direction and clearance above/around, then design it as a separate tray/part or custom top module.
- **Hinged side wing - side, size, hinge/support hardware and load** — A fold-out wing changes width, needs hinges/brackets or legs, may swing into walls or the parked car and carries a load; it is not generated. Resolution: Specify which side, wing width/depth, folded and deployed state, hinge/bracket/leg details, load and clearance, then model and check the swing and supports.
- **Drawer behind a door - exact configuration and hardware** — The model shows a separate door bay (C) and drawer bank (D) as the closest supported layout; a drawer concealed behind a door is not generated and its door/drawer hardware and clearances are unverified. Resolution: State one door or a pair, hinge side, drawer count/slides and whether the drawer is fixed to the door or inside a pull-out; then model the door/drawer detail and verify swing, slide travel and hardware.
- **Finished height - measured value to hold fixed** — The prompt holds the finished height fixed but gives no number; a 36.5 in fixture height is used as a placeholder and may not suit you or the bins. Resolution: Measure or choose the finished floor-to-top height and update the fixed-height constraint/value; all storage clearances recompute.
- **Remove biggest bin with the car parked - withdrawal path not checked** — The fixture includes a parked-car envelope, but the biggest bin dimensions, its lid/handle grip and the pull-out/lift path past the parked car are not modeled; modeled drawer/door motions do not answer this. Resolution: Measure the biggest bin and the gap to the parked car (including door-opening and walking space), and check the real pull-out/lift path; the current answer is not established.

### Validation findings (errors/warnings)

- ERROR `bay.tote-fit` — Bay 1 (totes): 6 lidded totes do not fit: Bay 1 (totes) cannot hold 3 across x 2 high totes of 24 x 18 x 15 in with 3 in hand-grip clearance. Available interior 74.500 W x 25.875 H x 23.750 D in; shortfalls: clear height 25.875 < required 31.250 in (2 rows x 15 in + 1 shelf(s) x 0.75 in + 0.5 in top/bottom clearance). Totes are not shrunk. Remedies: raise the work surface (or remove the lower shelf / reallocate a row), put totes in an adjacent module, or change the tote count/size explicitly.
- WARNING `structural.work-surface-deflection-warning` — Work surface deflection — Worktop (Rolling Tote Workbench): 240 lb centre point load on a 88.50 in span deflects 0.263 in (L/336). Limit L/300 = 0.295 in; bending stress 545 psi vs 1500 psi planning allowable. Estimated load at the L/300 deflection limit: 269 lb (L/360 warning threshold: 224 lb).
- WARNING `tool.missing-not-owned` — 6 required tools not marked as owned: Plan to borrow, rent, or acquire: Framing square / speed square, Bar clamps / spring clamps (4+), Spirit level (2 ft), Tape measure & pencil, Random-orbit sander, Table saw. Missing tools: square, clamps, level, tape-measure, sander, table-saw. This does not invalidate the geometry, but you cannot complete the build with the currently listed tools.

### Tool report

- Missing / not owned: square, clamps, level, tape-measure, sander, table-saw
- Outsourced cuts as modeled: 12
- Counts: 1 errors, 2 warnings, 7 passes
