# Held-back variation (run after development) — local parser demo

Mode: **local-parser** (limited local keyword parser - no live AI provider configured). This is NOT evidence of live natural-language model performance.

## Prompt

> I have a level garage floor and a short wall return, five mismatched lidded bins (about 20 x 14 x 10 in each). Build a rolling workbench with a removable tool insert and a drawer behind a door. Keep the finished height fixed at 46 in. I have a circular saw and a drill and may borrow a track saw. Can I remove the largest bin with the car parked?

## Assistant reply (verbatim)

I heard the garage rolling-workbench variation and applied the closest supported model to a new/filled garage fixture. Unsupported requirements are preserved as OPEN UNKNOWNS rather than silently modeled:
- Finished height: held fixed at 46 in (from your prompt).
- Storage: 5 lidded bins. The generator only models ONE uniform tote/bin size per bay, so the T bay is a 3 across x 2 high PLACEHOLDER using 20 x 14 x 10 in assumed per bin. MISMATCHED real bins are not shown to fit until you measure each one.
- Layout: bayLayout TD = tote placeholder bay + drawer bank as the closest supported option. A hinged door with a drawer concealed BEHIND a door is NOT generated (open unknown), nor are the removable tool insert or the hinged wing.
- Sloping floor / short wall return: the fixture assumes a level 180 x 180 in bay and does not draw the wall return; both are open unknowns with the missing measurements.
- Validation stays honest: any tote-fit or deflection contradiction at the fixed height is left visible in the findings (the placeholder 2-high uniform bay may not fit at the placeholder height); nothing is shrunk or hidden silently.
- Tools recorded as owned: circular saw + drill only. Missing tools and rip/outsource needs appear in the tool report in the analysis. Borrowing a table saw or track saw adds in-house rip capability the circular saw lacks: material cost is unchanged; the direct saving is avoiding any outsourced panel-cut fee (shown when explicitly enabled) plus trips/time. No live rental price is assumed, so no dollar saving is invented.
- "Can I remove the biggest bin with the car parked?" - NOT ESTABLISHED. The parked-car envelope is in the fixture, but the biggest bin size, grip/lid and its withdrawal path are missing; measure them before relying on it.
- parsed locally with BuildWorks' limited keyword parser (no AI provider configured). The model is a planning fixture; review the open unknowns and validation findings.

**Recomputed result:** 0 error(s), 2 warning(s), 9 passing check(s). Purchase subtotal $154.48; estimated checkout $169.93; budget remaining $730.07.
• Bay 1 (totes): 6 lidded totes fit: 3 across x 2 high totes (20 x 14 x 10 in incl. lid lips) fit in 62.500 W x 35.375 H x 23.750 D in clear interior; each pulls straight out 17.0 in (14 in deep + 3 in hand-grip clearance).

**What changed**
**Geometry & inputs**
• "Rolling Tote Workbench" width: 96 → 84 in
• "Rolling Tote Workbench" height: 36.5 → 46 in
• "Rolling Tote Workbench" shelvesPerDoorBay: 1 → 0
• "Rolling Tote Workbench" doorOpenAngle: 100 → 95
• "Rolling Tote Workbench" toteWidth: 24 → 20
• "Rolling Tote Workbench" toteDepth: 18 → 14
• "Rolling Tote Workbench" toteHeight: 15 → 10
• Solid count: 30 → 37; moving envelopes: 6 → 12
**Constraints & site**
• Added hard constraint "Finished height fixed" = 46
… (16 more diff line(s); use “show only what changed” for the full diff)

## Result summary

- Project: Rolling workbench for six lidded totes (garage.rolling-totes), revision 2
- Workbench params: {"width":84,"depth":26,"height":46,"frontOverhang":1.5,"sideOverhang":0.75,"bayLayout":"TD","drawersPerBank":1,"doorsPerBay":"1","hingeSide":"left","shelvesPerDoorBay":0,"binsPerBay":3,"doorOpenAngle":95,"caseMaterial":"plywood","frontMaterial":"plywood","frameNominal":"2x4","worktopMaterial":"plywood","worktopLayers":2,"includeLowerShelf":false,"replaceableTop":true,"casterType":"4.5in-owned","toteRows":2,"totesPerBay":3,"toteWidth":20,"toteDepth":14,"toteHeight":10,"toteHandleAllowance":3}
- Tools owned: circular-saw, drill-driver
- Fixed-height constraint: {"kind":"hard","key":"finished-height-fixed","label":"Finished height fixed","value":46,"unit":"in","source":"prompt","note":"Prompt requires the finished height to stay fixed at this value.","id":"c_d1c73160"}

### Open unknowns (unsupported / missing inputs preserved)

- **Turning space at the doorway and along the route** — The assembled rolling bench passes the 36 x 80 in opening on paper, but you may not be able to turn it in the shop or aisle. Resolution: Measure doorway approach, corridor width and turning radius, or plan to carry modular bays/top through and assemble in place with a second person.
- **Actual garage layout, floor slope and obstructions** — Synthetic room, car and wall obstruction are used for the journey; real placement may differ. Resolution: Measure the garage, car envelope, door swing, outlet/heater locations and floor slope, then edit the space and existing objects.
- **Exact tote handle/lid geometry and loaded weight** — The 3 in grip allowance and 5 lb empty shell weight are planning assumptions; loaded totes add weight and hand space may differ. Resolution: Measure your totes and loaded weight; adjust tote dimensions and drawer/tote loads.
- **Exact local prices, pack sizes and stock** — Totals and package rounding can change between markets and weeks. Resolution: Confirm each shopping line at your selected store or update the catalog.
- **Finish / coating system** — Finish choice affects weather protection, maintenance and cost but not the structural geometry. Resolution: Select products compatible with the material and exposure before building.
- **Short wall return - length, height and position** — The wall return limits where the bench parks, door/wing swing and clamp overhang access; it is not drawn in the fixture. Resolution: Measure the return length, height and position along the garage wall, then add it as an existing object and re-check clearances and door/wing swing.
- **5 mismatched lidded bins - actual dimensions** — The workbench generator supports only one uniform bin/tote size per bay; mismatched bins will not fit the uniform placeholder T bay as a group unless measured and arranged (or custom shelves/bays are designed). Resolution: Measure every bin (W x D x H including lid lip, handle and any stacking), label them and state which goes where; the current T bay uses a single placeholder size 20 x 14 x 10 in and is NOT a fit claim for the real bins.
- **Removable tool insert - tray size, tools and removal clearance** — A lift-out tool insert/tray is not generated by the current workbench model; the replaceable hardboard top is not the same feature. Resolution: Specify insert footprint/depth, which tools it holds, lift-out direction and clearance above/around, then design it as a separate tray/part or custom top module.
- **Drawer behind a door - exact configuration and hardware** — The model shows a separate door bay (C) and drawer bank (D) as the closest supported layout; a drawer concealed behind a door is not generated and its door/drawer hardware and clearances are unverified. Resolution: State one door or a pair, hinge side, drawer count/slides and whether the drawer is fixed to the door or inside a pull-out; then model the door/drawer detail and verify swing, slide travel and hardware.
- **Remove biggest bin with the car parked - withdrawal path not checked** — The fixture includes a parked-car envelope, but the biggest bin dimensions, its lid/handle grip and the pull-out/lift path past the parked car are not modeled; modeled drawer/door motions do not answer this. Resolution: Measure the biggest bin and the gap to the parked car (including door-opening and walking space), and check the real pull-out/lift path; the current answer is not established.

### Validation findings (errors/warnings)

- WARNING `ergonomic.height-mismatch` — Ergonomics — Worktop height: Top height 46.00 in vs. recommended 35.4–42.4 in for general assembly / woodworking (slightly below elbow) (user height 70 in, elbow ≈ 43.4 in). Outside the preferred range by 3.60 in high; adjust height or change the task preference.
- WARNING `tool.missing-not-owned` — 6 required tools not marked as owned: Plan to borrow, rent, or acquire: Framing square / speed square, Bar clamps / spring clamps (4+), Spirit level (2 ft), Tape measure & pencil, Random-orbit sander, Table saw. Missing tools: square, clamps, level, tape-measure, sander, table-saw. This does not invalidate the geometry, but you cannot complete the build with the currently listed tools.

### Tool report

- Missing / not owned: square, clamps, level, tape-measure, sander, table-saw
- Outsourced cuts as modeled: 13
- Counts: 0 errors, 2 warnings, 9 passes
