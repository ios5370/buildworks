# BuildWorks report — Intermittently heated workshop shed — water, air & insulation

**Revision 2 · Sheds & Structures · generated 12/27/2026, 5:52:16 PM · DRAFT — NOT FOR CONSTRUCTION**

> Suitable for viewing and a drafted shopping trip; local code/site review remains unresolved.

## What this package is suitable for

**Viewing / interactive inspection:** ready — 3D model, plan, elevations and cut maps generated from the same revision.
**Drafted store trip / shopping:** ready as a DRAFT one-trip list; unresolved store stock and estimate-vs-verified pricing are flagged line by line.
**Engineering review:** DRAFT ONLY for a qualified reviewer — implemented gravity checks pass/fail are shown separately; wind uplift, connections, site loads and sealed review are not done.
**Construction:** NOT approved. Local jurisdiction/site review, exterior envelope details and (where applicable) qualified engineering sign-off remain required.
**Headline:** Suitable for viewing and a drafted shopping trip; local code/site review remains unresolved.

## Independent project statuses

| Status | State | Summary | Details |
|---|---|---|---|
| Geometric fit | **PASS** | Fit and clearances clear | All modeled solids are inside the space and free of unintended collisions. All drawer, door, lid, bin, caster and access envelopes checked. Existing-object required clearances respected. |
| Stock allocation | **PASS** | All parts allocated | 14 sheet(s) / 68 board(s) allocated; sheet yield 93.4%, linear yield 84.1%. 7 inventory line(s) used, saving about $253.51 vs. buying all new. Every part is placed on a stock or purchased sheet/board with kerf accounted for. |
| Shopping completeness | **WARN** | Draft pricing / missing details | 27 purchase line(s); exact subtotal $2896.09, checkout with 10% contingency and 0% tax ≈ $3185.70. All lines have prices. 27 line(s) use sample estimates rather than verified live prices; 27 line(s) lack a product number. Quantities are computed from model parts, coverage rules, package rounding and inventory; tool needs are listed separately. |
| Local availability | **UNRESOLVED** | Needs store confirmation | Live stock was not queried from Lowe's or any retailer (no public store-inventory API is used). Every purchase line starts as availability "unknown"; confirm stock at your selected store or update the catalog after checking. 27 line(s) require a pre-trip stock confirmation. |
| Structural checks | **PASS** | Implemented checks pass | 3 implemented structural/safety checks pass. No structural warnings. Scope: bending deflection/stress of work surfaces, shelves, rafters and floor joists; caster, drawer-slide and wall-mount capacities; bearing pressure; tip-over restraint. Planning values only — not a sealed engineering review. |
| Jurisdictional review | **UNRESOLVED** | Local review unresolved | Fastener takeoff is a planning allowance — connection schedule and uplift path unresolved Local jurisdiction is unresolved Site-specific structural and code review not performed Shed model scope Active scenario assumptions |
| Tools & outsourced cuts | **WARN** | 6 tool(s) not owned | Owned: Tape measure & pencil, Circular saw, Drill/driver, Framing square / speed square. Not marked owned: Spirit level (2 ft), Sawhorses (2), Step ladder, Jigsaw, Bar clamps / spring clamps (4+), Caulk gun (borrow/rent/acquire or confirm an alternative). Field sheet cuts: 10 part(s) including 0 rip(s), 4 pure crosscut(s), 4 diagonal(s); field linear crosscuts: 73. Outsourced cuts needed with current tools: 0. |
| Water, air & insulation | **WARN** | Screening only — assumptions & review items | Use: intermittent workshop (conditioned/intermittently conditioned). Walls: whole-assembly R ≈ 13.6 (clear-cavity R 16.9, framing path R 6.5; cavity coverage 100%) · Roof / ceiling: whole-assembly R ≈ 19.8 (clear-cavity R 24.4, framing path R 8.3; cavity coverage 100%) · Floor over crawlspace: whole-assembly R ≈ 18.4 (clear-cavity R 23.6, framing path R 7.5; cavity coverage 100%). Water is traced to plausible exits only; grade/site discharge and product instructions remain unknown. Not a fluid simulation or hygrothermal rating. Walls: whole R 13.63 vs clear-cavity R 16.86; framing path 6.54; area-weighted U 0.0734 (not an average of R-values). Roof / ceiling: whole R 19.80 vs clear-cavity R 24.41; framing path 8.30; area-weighted U 0.0505 (not an average of R-values). Floor over crawlspace: whole R 18.43 vs clear-cavity R 23.59; framing path 7.47; area-weighted U 0.0543 (not an average of R-values). Roof covering → underlayment → drip edge → eave discharge: PASS · exit: Eave drip edge to gutter/ground — grade, gutter capacity and site discharge UNKNOWN (not invented). Cladding → WRB/drainage plane → rainscreen gap → foundation transition: UNRESOLVED · exit: Wall base/foundation discharge — grade, soils, groundwater and footing drainage UNKNOWN. Door/window head → jambs → sill/pan → exterior: UNRESOLVED · exit: Sill/threshold discharge to exterior splash zone — product-specific detailing must be verified. Wall base / floor edge → grade → footing or slab drainage: UNRESOLVED · exit: Ground surface / footing drain — UNKNOWN. Local site drainage and frost must be confirmed. Unresolved inputs: Site grade, soils, frost depth and roof/wall discharge destination; Product-specific permeance, seam/tape and installation instructions; Mechanical ventilation / occupancy schedule. |

## Inputs, constraints and unresolved information

- **Space:** 20 ft × 20 ft × 12 ft high (240 × 240 × 144 in).
- **Ergonomics:** user height 70 in; task general; work-zone depth 36 in; dominant hand right.
- **Intended loads:** work surface 200 lb; shelf 75 lb; drawer 30 lb; stored contents 100 lb; equipment 35 lb; wall hanging 50 lb; roof live 20 psf; floor live 40 psf; support bearing 150 psf.
- **Tools marked owned:** tape-measure, circular-saw, drill-driver, square.
- **Site:** (city/town unresolved), (county unresolved), Tennessee; jurisdiction resolved = false.

### Explicit constraints (preserved until edited)

- **HARD** · Never rip sheet goods = `true` (source: prompt) — No table saw and no ripping sheet goods. A 96 in cut that narrows a panel is still a rip.
- **PREFERENCE** · Prefer every 4x8 sheet left completely intact = `prefer-zero` (source: prompt) — Ideally zero sheet cuts; crosscuts, diagonals, opening cutouts and rips are counted separately.
- **PREFERENCE** · Shop at local Lowe's = `Lowe's` (source: prompt) — Prices/stock are sample estimates until confirmed at the selected store.
- **HARD** · Design for code compliance and structural review = `true` (source: prompt) — A draft package for review — never a substitute for the local authority or a qualified engineer.
- **HARD** · Owned tools: small circular saw, crosscut 2x4s = `tape-measure,circular-saw,drill-driver,square` (source: prompt) — No table saw; no sheet rips. Other tools are flagged as acquire/borrow/rent.
- **PREFERENCE** · Minimum usable floor area = `64` sq ft (source: scenario) — Scenario assumption so cost minimization cannot choose a useless tiny shed.
- **HARD** · Usable door at least 32 in clear = `32` in (source: scenario) — Scenario assumption; confirm final door product and rough opening.

### Assumptions

- **Jurisdiction for this test:** Tennessee statewide 2018 IRC context; no city/county assumed — _The prompt says Tennessee. State code adoption can be cited, but permit exemptions, amendments and site loads are local._
- **Available pad:** Level 20 x 20 ft pad with 12 ft available height; door-side approach kept clear — _Gives the solver room to compare 8x8 through 12x16-ish footprints and keeps door/lid clearances inside the workspace._
- **Search area bounds:** 64 sq ft minimum, 200 sq ft maximum footprint — _Common IRC R105.2 accessory-structure exemption threshold is used only as a labeled scenario bound; it is not a permit determination._
- **Loads and roof:** 20 psf roof live load, 40 psf floor live load, 10 psf roof dead allowance, 12 psf floor dead, 3:12 gable roof, 16 in o.c. framing, wall heights 96 or 108 in — _Conservative planning values for a draft review. Site-specific wind, snow, seismic, uplift and connections remain unresolved._
- **Tools available:** Circular saw (crosscut capability), drill/driver, tape measure and square — _From prompt: small circular saw, can crosscut 2x4s, no table saw. Other tools are reported as needed._
- **Sheathing product actual size:** OSB sheathing nominal 4x8 modeled at actual 47-7/8 x 95-7/8 in; plywood deck at 48 x 96 in — _LP OSB Sheathing published size is 47-7/8 x 95-7/8 in (sized for spacing). Actual thickness and panel rating of the purchased product must be confirmed._
- **Shopping list:** Sample catalog estimates, one store trip; tax rate 0% until changed; 10% contingency; local pickup — _No store inventory or live pricing API is used; the list is editable and each line links to its source._
- **Working dimensions:** Inches, pounds and degrees internally; metric input is converted on entry — _One consistent engine unit avoids rounding errors before fit checks._
- **Engineering values:** Conservative planning properties and load assumptions are listed in the validation report; no sealed engineering — _The application is a planning tool, not a substitute for a licensed engineer._
- **Prices and stock:** Catalog prices are labeled sample estimates unless marked verified; live store stock is not queried — _No public retailer inventory API is used; confirm before travel._

### Unknowns / unresolved decisions

- **[OPEN]** **City/town and county having jurisdiction** — Permit exemptions, zoning setbacks, adopted amendments, inspections and site loads depend on the local jurisdiction, not just the state. Resolution needed: Enter the municipality and county, check the local building department and zoning rules, and confirm whether a permit or sealed review is required.
- **[OPEN]** **Site wind, snow, seismic, exposure and soil conditions** — Tennessee has statewide adopted codes but site-specific wind/snow/seismic values, soil bearing and drainage control foundation and connection design. Resolution needed: Provide the site address to a qualified designer/official and confirm design values, uplift/uplift connectors, drainage and frost depth.
- **[OPEN]** **Permit exemption and zoning setbacks** — A 200 sq ft threshold is a common IRC R105.2 exemption, but local amendments, HOAs, setbacks, height limits and use restrictions may override it. Resolution needed: Ask the local building department and zoning office in writing before ordering or building.
- **[OPEN]** **Weather-resistive barrier, siding, flashing, ventilation and door/window selections** — The model includes sheathing and a sample door/roof allowance, not a complete weather-tight exterior system or final roof/door product selection. Resolution needed: Select an approved wall/roof assembly, flashing and ventilation details for the site; update catalog items and re-run validation.
- **[OPEN]** **Lowe's store inventory and current prices** — Catalog lines are sample estimates or verified product identities without live stock or captured price. Resolution needed: Confirm stock/price at your local Lowe's or via Lowe's site/app before making the trip.
- **[OPEN]** **Exact local prices, pack sizes and stock** — Totals and package rounding can change between markets and weeks. Resolution needed: Confirm each shopping line at your selected store or update the catalog.
- **[OPEN]** **Finish / coating system** — Finish choice affects weather protection, maintenance and cost but not the structural geometry. Resolution needed: Select products compatible with the material and exposure before building.

## Geometry, space and weights

- Top-level modules/nodes: 1; evaluated solids: 85; moving/access envelopes: 2; estimated modeled weight: 1718 lb; usable footprint (shed or modules): 64 sq ft.
- Evaluated overall extents: x 59.33–180.67, y 0.00–123.88, z 142.25–240.00 in.
- **Storage Shed** (shed.gable): footprint 10 ft 1 5/16 in × 8 ft 1 3/4 in × 10 ft 3 7/8 in high; weight 1717 lb.

## Shed candidate search (bounded enumeration)

- **Solver status:** FEASIBLE — 10 feasible candidate(s) meet all hard constraints. Zero sheet cuts were not achievable in the searched bounds under the no-rip rule; the best compromise (8 x 8 ft (96 x 96 in) gable roof, 96 in walls, framed floor, 2x6 joists, 2x4 rafters) needs 10 field-cut sheet part(s) and 0 rips. Review the quantified relaxation options.
- **Search mode:** enumerated; **optimality claim:** Optimality is not claimed over continuous dimensions. The solver enumerates the finite footprint/wall/floor/roof set in constraints, rejects any candidate with a hard violation before ranking, and ranks feasible candidates by three published objectives (fewest field sheet cuts, lowest estimated checkout, greatest usable floor area).
- **Search bounds:** 16 footprints × 2 wall heights × 1 roof styles × 2 floor systems (framed / slab), capped at 120; **evaluated:** 61; feasible: **10**; rejected: **54** (reasons listed below).
- **Hard rules:** no sheet rips = ON; sheet-cut policy = `prefer-zero`; only-owned-tools = off; usable floor area 64–200 sq ft; door ≥ 32 in wide; max footprint 192 × 192 in.

### Feasible candidates (ranked by fewest field sheet cuts, then cost, then area)

| Rank | Candidate | Area sq ft | Field-cut sheet parts | Sheet rips | Checkout est. | Sheets | Notes |
|---:|---|---:|---:|---:|---:|---:|---|
| 1 | 8 x 8 ft (96 x 96 in) gable roof, 96 in walls, framed floor, 2x6 joists, 2x4 rafters | 64 | 10 | 0 | $3,140.32 | 14 | zero sheet cuts preferred but not achieved: 10 sheet part(s) require cuts (0 rip; 0 rip part(s) explicitly outsourced to store panel saw) |
| 2 | 8 x 8 ft (96 x 96 in) gable roof, 96 in walls, slab floor, 2x4 rafters | 64 | 10 | 0 | $3,489.46 | 12 | zero sheet cuts preferred but not achieved: 10 sheet part(s) require cuts (0 rip; 0 rip part(s) explicitly outsourced to store panel saw) |
| 3 | 12 x 8 ft (144 x 96 in) gable roof, 96 in walls, framed floor, 2x6 joists, 2x4 rafters | 96 | 11 | 0 | $4,038.29 | 19 | zero sheet cuts preferred but not achieved: 11 sheet part(s) require cuts (0 rip; 0 rip part(s) explicitly outsourced to store panel saw) |
| 4 | 12 x 8 ft (144 x 96 in) gable roof, 96 in walls, slab floor, 2x4 rafters | 96 | 11 | 0 | $4,474.73 | 16 | zero sheet cuts preferred but not achieved: 11 sheet part(s) require cuts (0 rip; 0 rip part(s) explicitly outsourced to store panel saw) |
| 5 | 8 x 12 ft (96 x 144 in) gable roof, 96 in walls, slab floor, 2x4 rafters | 96 | 12 | 0 | $4,552.00 | 16 | zero sheet cuts preferred but not achieved: 12 sheet part(s) require cuts (0 rip; 0 rip part(s) explicitly outsourced to store panel saw) |
| 6 | 12 x 12 ft (144 x 144 in) gable roof, 96 in walls, slab floor, 2x4 rafters | 144 | 13 | 0 | $5,715.64 | 20 | zero sheet cuts preferred but not achieved: 13 sheet part(s) require cuts (0 rip; 0 rip part(s) explicitly outsourced to store panel saw) |
| 7 | 8 x 12 ft (96 x 144 in) gable roof, 96 in walls, framed floor, 2x6 joists, 2x4 rafters | 96 | 14 | 0 | $4,188.09 | 20 | zero sheet cuts preferred but not achieved: 14 sheet part(s) require cuts (0 rip; 0 rip part(s) explicitly outsourced to store panel saw) |
| 8 | 8 x 16 ft (96 x 192 in) gable roof, 96 in walls, slab floor, 2x4 rafters | 128 | 14 | 0 | $5,569.09 | 20 | zero sheet cuts preferred but not achieved: 14 sheet part(s) require cuts (0 rip; 0 rip part(s) explicitly outsourced to store panel saw) |
| 9 | 12 x 16 ft (144 x 192 in) gable roof, 96 in walls, slab floor, 2x4 rafters | 192 | 15 | 0 | $6,858.78 | 24 | zero sheet cuts preferred but not achieved: 15 sheet part(s) require cuts (0 rip; 0 rip part(s) explicitly outsourced to store panel saw) |
| 10 | 12 x 12 ft (144 x 144 in) gable roof, 96 in walls, framed floor, 2x6 joists, 2x4 rafters | 144 | 16 | 0 | $5,230.43 | 26 | zero sheet cuts preferred but not achieved: 16 sheet part(s) require cuts (0 rip; 0 rip part(s) explicitly outsourced to store panel saw) |

**Distinct objective winners (fewer than three if candidates coincide):**

- Fewest field sheet cuts: 8 x 8 ft (96 x 96 in) gable roof, 96 in walls, framed floor, 2x6 joists, 2x4 rafters
- Lowest estimated checkout: 8 x 8 ft (96 x 96 in) gable roof, 96 in walls, framed floor, 2x6 joists, 2x4 rafters
- Greatest usable floor area within limits: 12 x 16 ft (144 x 192 in) gable roof, 96 in walls, slab floor, 2x4 rafters

### Smallest known relaxations / compromises (not applied automatically)

- **Accept the minimum field sheet cuts while keeping the no-rip rule** — With rips banned, no candidate in the searched bounds leaves every 4x8 sheet completely intact. Intact panels cannot cover the door opening, gables and roof to this geometry without at least some field cuts.  
  - Quantified: At least 10 sheet part(s) must be field-cut (minimum 2 opening cutout part(s), 4 diagonal gable cut(s)) — e.g. 8 x 8 ft (96 x 96 in) gable roof, 96 in walls, framed floor, 2x6 joists, 2x4 rafters.
  - Would allow: cand-96x96-w96-framed, cand-96x96-w96-slab
- **Allow sheet rips (requires a table saw/track saw or supplier cut)** — Relaxes the hard no-rip rule. The listed parts would need longitudinal rips, which are counted explicitly, not silently accepted.  
  - Quantified: Would make 13 additional candidate(s) feasible; fewest sheet rips = 2 part(s) (e.g. 8 x 10 ft (96 x 120 in) gable roof, 96 in walls, slab floor, 2x4 rafters).
  - Would allow: cand-96x120-w96-slab, cand-144x120-w96-slab, cand-96x120-w96-framed, cand-144x120-w96-framed

### Rejected candidates and reasons (first 40 of 54)

- **8 x 8 ft (96 x 96 in) gable roof, 108 in walls, framed floor, 2x6 joists, 2x4 rafters** — Panel coverage — front wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 95.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — back wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 95.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — left wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 96.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — right wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 96.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height.
- **8 x 8 ft (96 x 96 in) gable roof, 108 in walls, slab floor, 2x4 rafters** — Panel coverage — front wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 95.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — back wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 95.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — left wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 96.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — right wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 96.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height.
- **8 x 10 ft (96 x 120 in) gable roof, 96 in walls, framed floor, 2x6 joists, 2x4 rafters** — no-rip rule violated: 2 sheet part(s) require a longitudinal rip (Storage Shed left wall sheathing 24 x 95.875 (Storage Shed); Storage Shed right wall sheathing 24 x 95.875 (Storage Shed))
- **8 x 10 ft (96 x 120 in) gable roof, 96 in walls, slab floor, 2x4 rafters** — no-rip rule violated: 2 sheet part(s) require a longitudinal rip (Storage Shed left wall sheathing 24 x 95.875 (Storage Shed); Storage Shed right wall sheathing 24 x 95.875 (Storage Shed))
- **8 x 10 ft (96 x 120 in) gable roof, 108 in walls, framed floor, 2x6 joists, 2x4 rafters** — Panel coverage — front wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 95.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — back wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 95.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — left wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 24.000 in ripped filler: covered width 120.000 in vs. required 120.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — right wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 24.000 in ripped filler: covered width 120.000 in vs. required 120.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | no-rip rule violated: 2 sheet part(s) require a longitudinal rip (Storage Shed left wall sheathing 24 x 95.875 (Storage Shed); Storage Shed right wall sheathing 24 x 95.875 (Storage Shed))
- **8 x 10 ft (96 x 120 in) gable roof, 108 in walls, slab floor, 2x4 rafters** — Panel coverage — front wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 95.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — back wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 95.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — left wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 24.000 in ripped filler: covered width 120.000 in vs. required 120.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — right wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 24.000 in ripped filler: covered width 120.000 in vs. required 120.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | no-rip rule violated: 2 sheet part(s) require a longitudinal rip (Storage Shed left wall sheathing 24 x 95.875 (Storage Shed); Storage Shed right wall sheathing 24 x 95.875 (Storage Shed))
- **8 x 12 ft (96 x 144 in) gable roof, 108 in walls, framed floor, 2x6 joists, 2x4 rafters** — Panel coverage — front wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 95.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — back wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 95.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — left wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 144.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — right wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 144.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height.
- **8 x 12 ft (96 x 144 in) gable roof, 108 in walls, slab floor, 2x4 rafters** — Panel coverage — front wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 95.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — back wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 95.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — left wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 144.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — right wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 144.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height.
- **8 x 16 ft (96 x 192 in) gable roof, 96 in walls, framed floor, 2x6 joists, 2x4 rafters** — Cannot make part: Storage Shed 4x4 floor skids (Storage Shed): Required length 192.000 in (+ trim/kerf) exceeds purchased board length 192.00 in (4x4 x 16 ft ground-contact pressure-treated).
- **8 x 16 ft (96 x 192 in) gable roof, 108 in walls, framed floor, 2x6 joists, 2x4 rafters** — Panel coverage — front wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 95.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — back wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 95.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — left wall sheathing coverage (Storage Shed): 4 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 191.875 in vs. required 192.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — right wall sheathing coverage (Storage Shed): 4 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 191.875 in vs. required 192.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | …and 1 more base error(s)
- **8 x 16 ft (96 x 192 in) gable roof, 108 in walls, slab floor, 2x4 rafters** — Panel coverage — front wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 95.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — back wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 95.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — left wall sheathing coverage (Storage Shed): 4 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 191.875 in vs. required 192.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — right wall sheathing coverage (Storage Shed): 4 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 191.875 in vs. required 192.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height.
- **9 x 12 ft (108 x 144 in) gable roof, 96 in walls, framed floor, 2x6 joists, 2x4 rafters** — no-rip rule violated: 5 sheet part(s) require a longitudinal rip (Storage Shed floor deck panel 12 x 96 (Storage Shed); Storage Shed front wall sheathing 11.125 x 95.875 (Storage Shed))
- **9 x 12 ft (108 x 144 in) gable roof, 96 in walls, slab floor, 2x4 rafters** — no-rip rule violated: 4 sheet part(s) require a longitudinal rip (Storage Shed front wall sheathing 11.125 x 95.875 (Storage Shed); Storage Shed back wall sheathing 11.125 x 95.875 (Storage Shed))
- **9 x 12 ft (108 x 144 in) gable roof, 108 in walls, framed floor, 2x6 joists, 2x4 rafters** — Panel coverage — front wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 11.125 in ripped filler: covered width 107.125 in vs. required 107.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — back wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 11.125 in ripped filler: covered width 107.125 in vs. required 107.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — left wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 144.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — right wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 144.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | no-rip rule violated: 5 sheet part(s) require a longitudinal rip (Storage Shed floor deck panel 12 x 96 (Storage Shed); Storage Shed front wall sheathing 11.125 x 95.875 (Storage Shed))
- **9 x 12 ft (108 x 144 in) gable roof, 108 in walls, slab floor, 2x4 rafters** — Panel coverage — front wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 11.125 in ripped filler: covered width 107.125 in vs. required 107.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — back wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 11.125 in ripped filler: covered width 107.125 in vs. required 107.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — left wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 144.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — right wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 144.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | no-rip rule violated: 4 sheet part(s) require a longitudinal rip (Storage Shed front wall sheathing 11.125 x 95.875 (Storage Shed); Storage Shed back wall sheathing 11.125 x 95.875 (Storage Shed))
- **10 x 10 ft (120 x 120 in) gable roof, 96 in walls, framed floor, 2x6 joists, 2x4 rafters** — no-rip rule violated: 8 sheet part(s) require a longitudinal rip (Storage Shed floor deck panel 24 x 96 (Storage Shed); Storage Shed floor deck panel 24 x 24 (Storage Shed))
- **10 x 10 ft (120 x 120 in) gable roof, 96 in walls, slab floor, 2x4 rafters** — no-rip rule violated: 6 sheet part(s) require a longitudinal rip (Storage Shed front wall sheathing 23.125 x 95.875 (Storage Shed); Storage Shed back wall sheathing 23.125 x 95.875 (Storage Shed))
- **10 x 10 ft (120 x 120 in) gable roof, 108 in walls, framed floor, 2x6 joists, 2x4 rafters** — Panel coverage — front wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 23.125 in ripped filler: covered width 119.125 in vs. required 119.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — back wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 23.125 in ripped filler: covered width 119.125 in vs. required 119.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — left wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 24.000 in ripped filler: covered width 120.000 in vs. required 120.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — right wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 24.000 in ripped filler: covered width 120.000 in vs. required 120.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | no-rip rule violated: 8 sheet part(s) require a longitudinal rip (Storage Shed floor deck panel 24 x 96 (Storage Shed); Storage Shed floor deck panel 24 x 24 (Storage Shed))
- **10 x 10 ft (120 x 120 in) gable roof, 108 in walls, slab floor, 2x4 rafters** — Panel coverage — front wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 23.125 in ripped filler: covered width 119.125 in vs. required 119.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — back wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 23.125 in ripped filler: covered width 119.125 in vs. required 119.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — left wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 24.000 in ripped filler: covered width 120.000 in vs. required 120.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — right wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 24.000 in ripped filler: covered width 120.000 in vs. required 120.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | no-rip rule violated: 6 sheet part(s) require a longitudinal rip (Storage Shed front wall sheathing 23.125 x 95.875 (Storage Shed); Storage Shed back wall sheathing 23.125 x 95.875 (Storage Shed))
- **10 x 12 ft (120 x 144 in) gable roof, 96 in walls, framed floor, 2x6 joists, 2x4 rafters** — no-rip rule violated: 5 sheet part(s) require a longitudinal rip (Storage Shed floor deck panel 24 x 96 (Storage Shed); Storage Shed front wall sheathing 23.125 x 95.875 (Storage Shed))
- **10 x 12 ft (120 x 144 in) gable roof, 96 in walls, slab floor, 2x4 rafters** — no-rip rule violated: 4 sheet part(s) require a longitudinal rip (Storage Shed front wall sheathing 23.125 x 95.875 (Storage Shed); Storage Shed back wall sheathing 23.125 x 95.875 (Storage Shed))
- **10 x 12 ft (120 x 144 in) gable roof, 108 in walls, framed floor, 2x6 joists, 2x4 rafters** — Panel coverage — front wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 23.125 in ripped filler: covered width 119.125 in vs. required 119.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — back wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 23.125 in ripped filler: covered width 119.125 in vs. required 119.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — left wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 144.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — right wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 144.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | no-rip rule violated: 5 sheet part(s) require a longitudinal rip (Storage Shed floor deck panel 24 x 96 (Storage Shed); Storage Shed front wall sheathing 23.125 x 95.875 (Storage Shed))
- **10 x 12 ft (120 x 144 in) gable roof, 108 in walls, slab floor, 2x4 rafters** — Panel coverage — front wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 23.125 in ripped filler: covered width 119.125 in vs. required 119.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — back wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 23.125 in ripped filler: covered width 119.125 in vs. required 119.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — left wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 144.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — right wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 144.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | no-rip rule violated: 4 sheet part(s) require a longitudinal rip (Storage Shed front wall sheathing 23.125 x 95.875 (Storage Shed); Storage Shed back wall sheathing 23.125 x 95.875 (Storage Shed))
- **10 x 16 ft (120 x 192 in) gable roof, 96 in walls, framed floor, 2x6 joists, 2x4 rafters** — Cannot make part: Storage Shed 4x4 floor skids (Storage Shed): Required length 192.000 in (+ trim/kerf) exceeds purchased board length 192.00 in (4x4 x 16 ft ground-contact pressure-treated). | no-rip rule violated: 6 sheet part(s) require a longitudinal rip (Storage Shed floor deck panel 24 x 96 (Storage Shed); Storage Shed front wall sheathing 23.125 x 95.875 (Storage Shed))
- **10 x 16 ft (120 x 192 in) gable roof, 96 in walls, slab floor, 2x4 rafters** — no-rip rule violated: 4 sheet part(s) require a longitudinal rip (Storage Shed front wall sheathing 23.125 x 95.875 (Storage Shed); Storage Shed back wall sheathing 23.125 x 95.875 (Storage Shed))
- **10 x 16 ft (120 x 192 in) gable roof, 108 in walls, framed floor, 2x6 joists, 2x4 rafters** — Panel coverage — front wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 23.125 in ripped filler: covered width 119.125 in vs. required 119.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — back wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 23.125 in ripped filler: covered width 119.125 in vs. required 119.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — left wall sheathing coverage (Storage Shed): 4 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 191.875 in vs. required 192.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — right wall sheathing coverage (Storage Shed): 4 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 191.875 in vs. required 192.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | …and 1 more base error(s) | no-rip rule violated: 6 sheet part(s) require a longitudinal rip (Storage Shed floor deck panel 24 x 96 (Storage Shed); Storage Shed front wall sheathing 23.125 x 95.875 (Storage Shed))
- **10 x 16 ft (120 x 192 in) gable roof, 108 in walls, slab floor, 2x4 rafters** — Panel coverage — front wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 23.125 in ripped filler: covered width 119.125 in vs. required 119.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — back wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 23.125 in ripped filler: covered width 119.125 in vs. required 119.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — left wall sheathing coverage (Storage Shed): 4 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 191.875 in vs. required 192.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — right wall sheathing coverage (Storage Shed): 4 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 191.875 in vs. required 192.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | no-rip rule violated: 4 sheet part(s) require a longitudinal rip (Storage Shed front wall sheathing 23.125 x 95.875 (Storage Shed); Storage Shed back wall sheathing 23.125 x 95.875 (Storage Shed))
- **11 x 12 ft (132 x 144 in) gable roof, 96 in walls, framed floor, 2x6 joists, 2x4 rafters** — no-rip rule violated: 5 sheet part(s) require a longitudinal rip (Storage Shed floor deck panel 36 x 96 (Storage Shed); Storage Shed front wall sheathing 35.125 x 95.875 (Storage Shed))
- **11 x 12 ft (132 x 144 in) gable roof, 96 in walls, slab floor, 2x4 rafters** — no-rip rule violated: 4 sheet part(s) require a longitudinal rip (Storage Shed front wall sheathing 35.125 x 95.875 (Storage Shed); Storage Shed back wall sheathing 35.125 x 95.875 (Storage Shed))
- **11 x 12 ft (132 x 144 in) gable roof, 108 in walls, framed floor, 2x6 joists, 2x4 rafters** — Panel coverage — front wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 35.125 in ripped filler: covered width 131.125 in vs. required 131.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — back wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 35.125 in ripped filler: covered width 131.125 in vs. required 131.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — left wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 144.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — right wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 144.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | no-rip rule violated: 5 sheet part(s) require a longitudinal rip (Storage Shed floor deck panel 36 x 96 (Storage Shed); Storage Shed front wall sheathing 35.125 x 95.875 (Storage Shed))
- **11 x 12 ft (132 x 144 in) gable roof, 108 in walls, slab floor, 2x4 rafters** — Panel coverage — front wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 35.125 in ripped filler: covered width 131.125 in vs. required 131.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — back wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 35.125 in ripped filler: covered width 131.125 in vs. required 131.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — left wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 144.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — right wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 144.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | no-rip rule violated: 4 sheet part(s) require a longitudinal rip (Storage Shed front wall sheathing 35.125 x 95.875 (Storage Shed); Storage Shed back wall sheathing 35.125 x 95.875 (Storage Shed))
- **12 x 8 ft (144 x 96 in) gable roof, 108 in walls, framed floor, 2x6 joists, 2x4 rafters** — Panel coverage — front wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 143.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — back wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 143.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — left wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 96.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — right wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 96.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height.
- **12 x 8 ft (144 x 96 in) gable roof, 108 in walls, slab floor, 2x4 rafters** — Panel coverage — front wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 143.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — back wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 143.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — left wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 96.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — right wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 96.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height.
- **12 x 10 ft (144 x 120 in) gable roof, 96 in walls, framed floor, 2x6 joists, 2x4 rafters** — no-rip rule violated: 2 sheet part(s) require a longitudinal rip (Storage Shed left wall sheathing 24 x 95.875 (Storage Shed); Storage Shed right wall sheathing 24 x 95.875 (Storage Shed))
- **12 x 10 ft (144 x 120 in) gable roof, 96 in walls, slab floor, 2x4 rafters** — no-rip rule violated: 2 sheet part(s) require a longitudinal rip (Storage Shed left wall sheathing 24 x 95.875 (Storage Shed); Storage Shed right wall sheathing 24 x 95.875 (Storage Shed))
- **12 x 10 ft (144 x 120 in) gable roof, 108 in walls, framed floor, 2x6 joists, 2x4 rafters** — Panel coverage — front wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 143.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — back wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 143.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — left wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 24.000 in ripped filler: covered width 120.000 in vs. required 120.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — right wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 24.000 in ripped filler: covered width 120.000 in vs. required 120.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | no-rip rule violated: 2 sheet part(s) require a longitudinal rip (Storage Shed left wall sheathing 24 x 95.875 (Storage Shed); Storage Shed right wall sheathing 24 x 95.875 (Storage Shed))
- **12 x 10 ft (144 x 120 in) gable roof, 108 in walls, slab floor, 2x4 rafters** — Panel coverage — front wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 143.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — back wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 143.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — left wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 24.000 in ripped filler: covered width 120.000 in vs. required 120.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — right wall sheathing coverage (Storage Shed): 2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams plus a 24.000 in ripped filler: covered width 120.000 in vs. required 120.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | no-rip rule violated: 2 sheet part(s) require a longitudinal rip (Storage Shed left wall sheathing 24 x 95.875 (Storage Shed); Storage Shed right wall sheathing 24 x 95.875 (Storage Shed))
- **12 x 12 ft (144 x 144 in) gable roof, 108 in walls, framed floor, 2x6 joists, 2x4 rafters** — Panel coverage — front wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 143.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — back wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 143.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — left wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 144.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — right wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 144.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height.
- **12 x 12 ft (144 x 144 in) gable roof, 108 in walls, slab floor, 2x4 rafters** — Panel coverage — front wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 143.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — back wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 143.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — left wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 144.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height. | Panel coverage — right wall sheathing coverage (Storage Shed): 3 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 143.875 in vs. required 144.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 108.000 in (max 0.25 in top gap). Height shortfall 12.125 in: use a taller panel/length or reduce wall height.
- **12 x 16 ft (144 x 192 in) gable roof, 96 in walls, framed floor, 2x6 joists, 2x4 rafters** — Cannot make part: Storage Shed 4x4 floor skids (Storage Shed): Required length 192.000 in (+ trim/kerf) exceeds purchased board length 192.00 in (4x4 x 16 ft ground-contact pressure-treated).

## Water management, air, insulation and containment (screening only)

- **Intended use:** intermittent-workshop (conditioned / intermittently conditioned); status **needs-review**. Use: intermittent workshop (conditioned/intermittently conditioned). Walls: whole-assembly R ≈ 13.6 (clear-cavity R 16.9, framing path R 6.5; cavity coverage 100%) · Roof / ceiling: whole-assembly R ≈ 19.8 (clear-cavity R 24.4, framing path R 8.3; cavity coverage 100%) · Floor over crawlspace: whole-assembly R ≈ 18.4 (clear-cavity R 23.6, framing path R 7.5; cavity coverage 100%). Water is traced to plausible exits only; grade/site discharge and product instructions remain unknown. Not a fluid simulation or hygrothermal rating.
- **Limits:** Basic steady-state dew-point screening only — not a hygrothermal simulation and no condensation/mold immunity is claimed. Air leakage, thermal bridging beyond the stated framing fraction, real weather, solar gain, wind-washing and intermittent heating dynamics are not simulated. Water routing is geometry/defect screening, not a hydraulic model or watertightness test. No local code approval, rated-assembly listing or sealed engineering is provided.
- **Assumptions:** Use: intermittently heated workshop (not continuously conditioned). | Preliminary interior 68°F / 40% RH and exterior 24°F are placeholders until site climate data are entered. | Framing fractions: wall 15%, roof 12%, floor 13% — explicit assumptions, not measured takeoff. | Baffled vented roof cavity and drained/ventilated wall rainscreen are assumed; unvented assemblies require separate review. | Surface areas: wall 233.7 sq ft, roof 82.5 sq ft, floor 64.0 sq ft (summed from modeled wall/roof sheathing face areas; floor from footprint).
- **Missing / unresolved inputs:** Site grade, soils, frost depth and roof/wall discharge destination; Product-specific permeance, seam/tape and installation instructions; Mechanical ventilation / occupancy schedule.

### Thermal screening by area-weighted parallel paths (never an average of R-values)

U_path and R are in h·ft²·°F/Btu (R) and Btu/(h·ft²·°F) (U). Whole-assembly R = 1/U; clear-cavity R is shown separately and is not the whole-assembly value.

| System | Whole R | Clear-cavity R | Framing-path R | Missing-insulation path R | U | Framing fraction | Cavity coverage | Condensing surface °F | Interior dew point °F | Risk |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Walls | 13.63 | 16.86 | 6.54 | 6.54 | 0.0734 | 15.0% | 100% | 28.2 | 42.8 | possible |
| Roof / ceiling | 19.80 | 24.41 | 8.30 | 8.30 | 0.0505 | 12.0% | 100% | 25.7 | 42.8 | possible |
| Floor over crawlspace | 18.43 | 23.59 | 7.47 | 7.47 | 0.0543 | 13.0% | 100% | 24.3 | 42.8 | possible |

#### Walls layers (listed exterior → interior for wall/roof; floor stack order in table below)

| Layer | Role | Present | Thickness in | R | Perms | Coverage | Purchase quantity | Notes |
|---|---|---|---:|---:|---:|---:|---|---|
| Exterior lap siding / cladding (ventilated rainscreen finish) | cladding | yes | 0.750 | 0.94 | 3 | 100% | exterior-siding-panel-32sf × 9 |  |
| Weather-resistive barrier / drainage plane | wrb | yes | 0.020 | 0.00 | 5 | 100% | wrb-housewrap-3x100 × 1 |  |
| Drained & ventilated air gap (rainscreen) | drainage-plane | yes | 0.375 | 0.00 | 50 | 100% | existing / none | Assumption/planning value, not product-verified. |
| Existing 7/16 in OSB wall sheathing (structure) | sheathing | yes | 0.438 | 0.60 | 2 | 100% | existing / none |  |
| Mineral-wool cavity insulation, 3.5 in (2x4 cavity) | insulation (cavity) | yes | 3.500 | 14.70 | 50 | 100% | mineral-wool-r15-batt × 3 |  |
| Interior air barrier & vapor-retarding membrane | air-barrier | yes | 0.006 | 0.00 | 1 | 100% | air-barrier-membrane-400sf × 1 | Assumption/planning value, not product-verified. |
| Interior 1/2 in plywood wall finish | interior-finish | yes | 0.500 | 0.63 | 1 | 100% | interior-plywood-panel-32sf × 9 |  |

- Drying / vapor: Interior-side vapor/air control present (Interior air barrier & vapor-retarding membrane, Interior 1/2 in plywood wall finish); outward drying is the modeled direction. This is a screening statement only — air leakage and reservoir cladding can reverse the drying need.
- Basic dew-point screening: the condensing surface is estimated at 28.2°F versus interior dew point 42.8°F (POSSIBLE). This is a screening flag, not a prediction of condensation, mold or rot.
- Interior finish adds dead load (about 5 lb at ~0.5 lb/sq ft per 1/2 in plywood; planning approximation) and reduces room clear dimensions; structure and fire rating not re-engineered here.

#### Roof / ceiling layers (listed exterior → interior for wall/roof; floor stack order in table below)

| Layer | Role | Present | Thickness in | R | Perms | Coverage | Purchase quantity | Notes |
|---|---|---|---:|---:|---:|---:|---|---|
| Asphalt shingle roof covering | roof-covering | yes | 0.250 | 0.20 | 0.4 | 100% | existing / none |  |
| Roofing underlayment | underlayment | yes | 0.040 | 0.00 | 0.6 | 100% | existing / none |  |
| Ventilated roof cavity air path above insulation (baffle) | vent-path | yes | 1.500 | 0.00 | 50 | 100% | existing / none | Assumption/planning value, not product-verified. |
| Existing 7/16 in OSB roof sheathing / ceiling deck | sheathing | yes | 0.438 | 0.60 | 2 | 100% | existing / none |  |
| Mineral-wool cavity insulation, 5.5 in (2x6 rafter cavity) | insulation (cavity) | yes | 5.500 | 22.99 | 50 | 100% | mineral-wool-r23-batt × 2 |  |
| Interior ceiling air barrier & vapor-retarding membrane | air-barrier | yes | 0.006 | 0.00 | 1 | 100% | air-barrier-membrane-400sf × 1 | Assumption/planning value, not product-verified. |
| Interior 1/2 in plywood ceiling finish | interior-finish | yes | 0.500 | 0.63 | 1 | 100% | interior-plywood-panel-32sf × 3 |  |

- Drying / vapor: Ventilated roof cavity path is present (eave → baffle → ridge), which is the modeled drying route; shingles and underlayment are low-permeance on the exterior side (Asphalt shingle roof covering, Roofing underlayment). This relies on the vent path staying open and is not a hygrothermal calculation.
- Basic dew-point screening: the condensing surface is estimated at 25.7°F versus interior dew point 42.8°F (POSSIBLE). This is a screening flag, not a prediction of condensation, mold or rot.

#### Floor over crawlspace layers (listed exterior → interior for wall/roof; floor stack order in table below)

| Layer | Role | Present | Thickness in | R | Perms | Coverage | Purchase quantity | Notes |
|---|---|---|---:|---:|---:|---:|---|---|
| Existing 7/16 in OSB floor deck / subfloor | sheathing | yes | 0.438 | 0.60 | 2 | 100% | existing / none |  |
| Mineral-wool floor insulation, 5.5 in (2x6 joist cavity) | insulation (cavity) | yes | 5.500 | 22.99 | 50 | 100% | mineral-wool-r23-batt × 1 |  |
| Under-floor air barrier / ground-cover membrane | air-barrier | yes | 0.006 | 0.00 | 0.5 | 100% | air-barrier-membrane-400sf × 1 | Assumption/planning value, not product-verified. |
| Ventilated crawlspace air path below floor | vent-path | yes | 12.000 | 0.00 | 50 | 100% | existing / none | Assumption/planning value, not product-verified. |

- Drying / vapor: Exterior-side low-permeance layer(s) present (Under-floor air barrier / ground-cover membrane); inward drying must be evaluated and interior vapor retarders avoided unless analyzed.
- Basic dew-point screening: the condensing surface is estimated at 24.3°F versus interior dew point 42.8°F (POSSIBLE). This is a screening flag, not a prediction of condensation, mold or rot.

### Traced water routes (geometry/defect screening — not fluid simulation or watertightness test)

#### Roof covering → underlayment → drip edge → eave discharge — PASS

- **Roof covering sheds rain to eaves** — PASS: Shingles are the primary rain-shedding surface; they are not a standalone waterproofing plane.
- **Underlayment catches wind-driven/backed-up water** — PASS: Laps must run shingle-fashion down-slope; roof drip edge goes under underlayment at eave.
- **Roof deck supports and separates drainage plane** — PASS: Existing OSB roof sheathing; keep dry and ventilated.
- **Drip edge discharges to eave/gutter and away from wall** — PASS: Drip edge allowance is in the takeoff; discharge/gutter/ground splash path is NOT proven — grade and site discharge unknown.
- **Roof cavity ventilation/drying path** — PASS: Baffled vented path assumed; confirm continuous baffle, eave/ridge vents and insulation baffle clearance.
- **Exit / unresolved destination:** Eave drip edge to gutter/ground — grade, gutter capacity and site discharge UNKNOWN (not invented).

#### Cladding → WRB/drainage plane → rainscreen gap → foundation transition — UNRESOLVED

- **Exterior cladding sheds rain and protects WRB** — PASS: Ventilated lap siding over a drained gap; keep 1/4–3/8 in clear gap and open bottom/top.
- **Weather-resistive barrier / drainage plane** — PASS: WRB is the wall drainage plane; laps must shed down over flashings and terminate at the foundation drainage plane.
- **Drained & ventilated gap behind cladding** — PASS: Air gap behind cladding allows drainage and back-ventilation; keep bottom/top open.
- **Sheathing continuous behind WRB; end grain protected** — PASS: Sheathing sits behind the WRB; cut edges and bottom plates still need clearance/sealing.
- **Wall drainage transitions to foundation drainage** — UNRESOLVED: Grade, footing/foundation waterproofing, drain tile and splash discharge are NOT entered. The WRB cannot be credited with a proven exit below; confirm site grade, foundation drainage and capillary break.
- **Exit / unresolved destination:** Wall base/foundation discharge — grade, soils, groundwater and footing drainage UNKNOWN.

#### Door/window head → jambs → sill/pan → exterior — UNRESOLVED

- **Head flashing over window/door head, integrated over WRB** — PASS: Head/sill flashing strip is in the takeoff. Do not confuse roof drip edge with door/window head flashing; confirm product and end dams.
- **Jamb flashing & WRB returns at opening sides** — UNRESOLVED: Jamb flashing and WRB return details depend on the chosen door/window product and cladding; generic strip allowance exists but product-specific flange integration is not verified.
- **Sill pan/drainage & capillary break at threshold** — UNRESOLVED: Door sill flashing strip is allowed; sill pan end dams, slope, weeps and threshold capillary break must be confirmed for the selected door.
- **Roof drip edge is separate from opening head flashing** — PASS: Roof drip edge and door/window head flashing are tracked as distinct functions.
- **Exit / unresolved destination:** Sill/threshold discharge to exterior splash zone — product-specific detailing must be verified.

#### Wall base / floor edge → grade → footing or slab drainage — UNRESOLVED

- **Grade slopes away and wall/footing drainage discharges safely** — UNRESOLVED: Grade elevation, soil permeability, frost depth, footing drain and splash path are NOT entered. No safe discharge route is invented.
- **Capillary break / sill separation at wall base** — UNRESOLVED: No capillary-break layer on this wall; confirm sill/base detail and moisture barrier over exposed soil.
- **Exit / unresolved destination:** Ground surface / footing drain — UNKNOWN. Local site drainage and frost must be confirmed.


### Required water-management / containment accessories

- IN TAKEOFF — `flashing-roll-4in` × 1: Door/window head, jamb and sill flashing strip. Head flashing is separate from roof drip edge.
- IN TAKEOFF — `drip-edge-10ft` × 1: Roof eave/rake drip edge with underlayment over the drip-edge flange.

## Validation findings

Counts: **0 errors**, **14 warnings**, 10 passing, 3 informational.

### Errors (0)

_None._

### Warnings (14)

- **WARN · code · `shed.fastener-takeoff` — Fastener takeoff is a planning allowance — connection schedule and uplift path unresolved**  
  Shopping now includes explicit fasteners: 12 lb-box(es) sheathing nails (1068 planned), 3 lb-box(es) roofing nails (357 planned), 1 box(es) 5 lb exterior deck screws (72 planned), 1 box(es) structural screws (42 planned), 3 lb-box(es) 16d framing nails (140 planned) and 1 lb-box(es) 10d nails (56 planned). Quantities assume 6 in perimeter / 12 in field sheathing spacing and stated nails-per-pound. These are not engineered connector schedules: ridge/rafter-to-plate uplift connectors, bottom-plate anchor bolts, and continuous load path remain UNRESOLVED and must be selected for the site/wind exposure.
- **WARN · code · `code.jurisdiction-unresolved` — Local jurisdiction is unresolved**  
  Tennessee is known, but the city/town and county are not specified. Permit thresholds, zoning setbacks, adopted amendments, wind/snow/seismic values, and inspection requirements cannot be finalized until the local jurisdiction is identified and confirmed.
- **WARN · code · `code.site-review` — Site-specific structural and code review not performed**  
  Implemented checks cover selected gravity load paths with conservative planning values. Wind uplift/bracing, continuous load path connectors, site-specific snow/wind/seismic loads, drainage, frost depth, flashing/weatherproofing details, and local amendments remain for the local authority or a qualified design professional. This report is not stamped engineering.
- **WARN · envelope · `envelope.site-drainage-unknown` — Site grade, ground conditions and discharge path are unresolved**  
  No site grade, soil, groundwater, frost or gutter/downspout discharge information is entered. Wall/roof water is traced only to plausible exits; a safe discharge path is NOT established. Confirm site drainage and keep roof/wall discharge away from the foundation.
- **WARN · envelope · `envelope.dewpoint-screening` — Walls: steady-state dew-point screening flags possible condensation potential**  
  Walls: estimated condensing-surface temperature 28.2°F is below the interior dew point 42.8°F (interior 68°F / 40% RH, exterior 24°F). This is a basic screening flag, NOT proof of condensation, mold or rot; drying, air leakage, thermal bridges and real weather are not simulated.
- **WARN · envelope · `envelope.dewpoint-screening` — Roof / ceiling: steady-state dew-point screening flags possible condensation potential**  
  Roof / ceiling: estimated condensing-surface temperature 25.7°F is below the interior dew point 42.8°F (interior 68°F / 40% RH, exterior 24°F). This is a basic screening flag, NOT proof of condensation, mold or rot; drying, air leakage, thermal bridges and real weather are not simulated.
- **WARN · envelope · `envelope.dewpoint-screening` — Floor over crawlspace: steady-state dew-point screening flags possible condensation potential**  
  Floor over crawlspace: estimated condensing-surface temperature 24.3°F is below the interior dew point 42.8°F (interior 68°F / 40% RH, exterior 24°F). This is a basic screening flag, NOT proof of condensation, mold or rot; drying, air leakage, thermal bridges and real weather are not simulated.
- **WARN · envelope · `envelope.assembly-caveats` — Envelope assembly caveats need review**  
  Interior finish adds dead load (about 5 lb at ~0.5 lb/sq ft per 1/2 in plywood; planning approximation) and reduces room clear dimensions; structure and fire rating not re-engineered here.
- **WARN · inventory · `inventory.budget-exceeded` — Estimated checkout exceeds budget**  
  Estimated store checkout (purchases + contingency + tax) is $3185.70 vs. budget $1800.00. Reduce scope, use more stock, or record a higher budget.
- **WARN · shopping · `shopping.missing-link` — Product link missing: 10d common nails, 1 lb (sample estimate, approx. 65 nails)**  
  Add or verify a product URL in the catalog so the shopping list is traceable.
- **WARN · shopping · `shopping.missing-link` — Product link missing: 16d common framing nails, 1 lb (sample estimate, approx. 50 nails)**  
  Add or verify a product URL in the catalog so the shopping list is traceable.
- **WARN · shopping · `shopping.missing-link` — Product link missing: 8d ring-shank sheathing nails, 1 lb (sample estimate, approx. 90 nails)**  
  Add or verify a product URL in the catalog so the shopping list is traceable.
- **WARN · shopping · `shopping.missing-link` — Product link missing: Roofing nails, 1 lb (sample estimate, approx. 150 nails)**  
  Add or verify a product URL in the catalog so the shopping list is traceable.
- **WARN · tools · `tool.missing-not-owned` — 6 required tools not marked as owned**  
  Plan to borrow, rent, or acquire: Spirit level (2 ft), Sawhorses (2), Step ladder, Jigsaw, Bar clamps / spring clamps (4+), Caulk gun. Missing tools: level, sawhorses, ladder, jigsaw, clamps, caulk-gun. This does not invalidate the geometry, but you cannot complete the build with the currently listed tools.

### Informational (3)

- **INFO · code · `shed.model-scope` — Shed model scope**  
  This is a prescriptive-planning 3D model: floor, wall and roof framing, sheathing, door swing, and gravity load checks are modeled. Wind uplift, seismic, continuous load path connectors, site drainage, frost depth, flashing details, ventilation, exterior siding/trim, and local amendments are not fully engineered. Keep the engineering and jurisdictional statuses separate.
- **INFO · code · `project.assumptions` — Active scenario assumptions**  
  Jurisdiction for this test: Tennessee statewide 2018 IRC context; no city/county assumed | Available pad: Level 20 x 20 ft pad with 12 ft available height; door-side approach kept clear | Search area bounds: 64 sq ft minimum, 200 sq ft maximum footprint | Loads and roof: 20 psf roof live load, 40 psf floor live load, 10 psf roof dead allowance, 12 psf floor dead, 3:12 gable roof, 16 in o.c. framing, wall heights 96 or 108 in | Tools available: Circular saw (crosscut capability), drill/driver, tape measure and square | Sheathing product actual size: OSB sheathing nominal 4x8 modeled at actual 47-7/8 x 95-7/8 in; plywood deck at 48 x 96 in | Shopping list: Sample catalog estimates, one store trip; tax rate 0% until changed; 10% contingency; local pickup | Working dimensions: Inches, pounds and degrees internally; metric input is converted on entry | Engineering values: Conservative planning properties and load assumptions are listed in the validation report; no sealed engineering | Prices and stock: Catalog prices are labeled sample estimates unless marked verified; live store stock is not queried
- **INFO · geometry · `shed.roof-plan` — Roof panel layout**  
  OSB roof sheathing uses 4 full-width strips (2 per slope) crosscut to 61.85 in. Roof depth sheathing 96.00 in vs. footprint 96.00 in gives 0.00 in rake overhang per gable. Roof area 82.5 sq ft; allowance uses +10%: 3 bundles and 1 roll(s) of underlayment.

### Passing checks (10)

- **PASS · code · `code.door-clearance` — Door clear opening — Shed door clear opening**  
  Modeled clear opening 36.0 in wide × 80.0 in high vs. scenario minimum 32 in wide × 76 in high.
- **PASS · envelope · `envelope.thermal-screening` — Envelope thermal screening calculated with area-weighted parallel paths**  
  Whole modeled envelope area-weighted U ≈ 0.0652 Btu/(h·ft²·°F), effective R ≈ 15.33 (walls + roof + floor over 380 sq ft modeled surfaces). This is a preliminary screening estimate, not a rated assembly, energy code compliance or load calculation.
- **PASS · geometry · `geometry.panel-coverage` — Panel coverage — front wall sheathing coverage (Storage Shed)**  
  2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 95.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 96.000 in (max 0.25 in top gap). Edges must land on framing/blocking and be fastened per manufacturer. Height shortfall 0.125 in is within the 0.25 in top-gap/trim allowance
- **PASS · geometry · `geometry.panel-coverage` — Panel coverage — back wall sheathing coverage (Storage Shed)**  
  2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 95.125 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 96.000 in (max 0.25 in top gap). Edges must land on framing/blocking and be fastened per manufacturer. Height shortfall 0.125 in is within the 0.25 in top-gap/trim allowance
- **PASS · geometry · `geometry.panel-coverage` — Panel coverage — left wall sheathing coverage (Storage Shed)**  
  2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 96.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 96.000 in (max 0.25 in top gap). Edges must land on framing/blocking and be fastened per manufacturer. Height shortfall 0.125 in is within the 0.25 in top-gap/trim allowance
- **PASS · geometry · `geometry.panel-coverage` — Panel coverage — right wall sheathing coverage (Storage Shed)**  
  2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 96.000 in (allowance for corner/trim overlap 0.875 in); height available 95.875 in vs. required 96.000 in (max 0.25 in top gap). Edges must land on framing/blocking and be fastened per manufacturer. Height shortfall 0.125 in is within the 0.25 in top-gap/trim allowance
- **PASS · geometry · `geometry.panel-coverage` — Panel coverage — Gable sheathing coverage (Storage Shed)**  
  2 full-width panels at 47.875 in (actual) x 95.875 in with 0.125 in seams: covered width 95.875 in vs. required 95.125 in (allowance for corner/trim overlap 0.875 in); height available 11.891 in vs. required 11.891 in (max 0.25 in top gap). Edges must land on framing/blocking and be fastened per manufacturer.
- **PASS · structural · `structural.joist-check` — Floor joist check — Floor joists (Storage Shed)**  
  2x6 joists @ 16 in o.c., 46.25 in span between skids, 40 psf live + 10 psf dead: deflection 0.000 in vs. L/360 = 0.128 in; bending stress 196 psi vs. 1100 psi. Estimated total load capacity at deflection limit ≈ 29867 psf (live + dead).
- **PASS · structural · `structural.rafter-check` — Roof rafter check — Roof rafters (Storage Shed)**  
  2x6 rafters @ 16 in o.c., 60.00 in horizontal span (61.85 in slope at 3.0:12), 20 psf live + 12 psf dead: deflection 0.000 in vs. L/180 = 0.344 in; bending stress 218 psi vs. 1100 psi planning allowable. Estimated total load capacity at deflection limit ≈ 34434 psf (live + dead).
- **PASS · structural · `structural.bearing-pressure` — Support pressure — Shed floor load on skids (Storage Shed)**  
  Estimated loaded weight 1717 lb on 7.00 sq ft = 245.4 psf vs. 2000 psf planning limit. Assumes skids bear on firm, drained soil/gravel with allowable bearing 2000 psf (planning value). Confirm site soils.

## Cutting exceptions and tool capability

- Full factory panels left intact: **8** panel part(s).
- Full factory panels needing only opening cutout(s): **2** part(s) (counted as sheet cuts).
- Sheet pieces requiring a crosscut only: 4; requiring a longitudinal rip: **0**; diagonal cuts: 4; notch cuts: 0; hole cuts: 0.
- Total sheet part units requiring any field sheet cut: **10**; linear board cut units: 73.

| Sheet part requiring field cuts | Qty | Operations | Rip? |
|---|---:|---|---|
| Storage Shed front wall sheathing 47.875 x 95.875 (Storage Shed) | 2 | opening-cutout | no |
| Storage Shed gable sheathing blank 47.875 x 11.891 (trim to triangle) (Storage Shed) | 4 | crosscut, diagonal | no |
| Storage Shed roof sheathing panel 61.847 (slope) x 47.875 (along ridge) (Storage Shed) | 4 | crosscut | no |

### Tool requirements

- ✅ owned **circular-saw** — Set out and build framed floor; Frame shed walls; Install wall sheathing (+21 more) (24 references)
- ✅ owned **drill-driver** — Set out and build framed floor; Frame shed walls; Install wall sheathing (+3 more) (6 references)
- ✅ owned **tape-measure** — Set out and build framed floor; Frame shed walls; Install wall sheathing (+4 more) (7 references)
- ❌ not owned **level** — Set out and build framed floor; Frame shed walls; Install wall sheathing (+4 more) (7 references)
- ✅ owned **square** — Set out and build framed floor; Frame shed walls; Install wall sheathing (+3 more) (6 references)
- ❌ not owned **sawhorses** — Set out and build framed floor; Frame shed walls; Build gable roof framing, sheathing and covering (3 references)
- ❌ not owned **ladder** — Frame shed walls; Install wall sheathing; Build gable roof framing, sheathing and covering (+1 more) (4 references)
- ❌ not owned **jigsaw** — Install wall sheathing; Sheathe gable ends; Install shed door, trim and flashing (+2 more) (5 references)
- ❌ not owned **clamps** — Install wall sheathing (1 reference)
- ❌ not owned **caulk-gun** — Build gable roof framing, sheathing and covering; Install shed door, trim and flashing; Final envelope, ventilation and inspection review (3 references)

## Cut list (source parts for every manufactured piece)

| Part ID | Module | Description | Stock | Size (in) | Qty | Cut operations | From stock / buy | Stock IDs |
|---|---|---|---|---|---:|---|---|---|
| `shed-skids` (02f3cae6) | Storage Shed | Storage Shed 4x4 floor skids | treated-lumber 4x4 | 4x4 × 96" | 3 | crosscut | 0 / 3 | lbin-buy-treated-lumber-4x4-120-1, lbin-buy-treated-lumber-4x4-120-2, lbin-buy-treated-lumber-4x4-120-3 |
| `shed-joists` (02f3cae6) | Storage Shed | Storage Shed floor joists (2x6) | lumber 2x6 | 2x6 × 96" | 7 | crosscut | 0 / 7 | lbin-buy-lumber-2x6-120-1, lbin-buy-lumber-2x6-120-2, lbin-buy-lumber-2x6-120-3, lbin-buy-lumber-2x6-120-4, lbin-buy-lumber-2x6-120-5, lbin-buy-lumber-2x6-120-6, lbin-buy-lumber-2x6-120-7 |
| `shed-deck-48.0000x96.0000` (02f3cae6) | Storage Shed | Storage Shed floor deck panel 48 x 96 | plywood 0.75" | 48" × 96" | 2 | none | 2 / 0 | bin-inv-inv_1_lpg8-1, bin-inv-inv_1_lpg8-2 |
| `shed-plate-bottom-back` (02f3cae6) | Storage Shed | Storage Shed treated bottom plate — back | treated-lumber 2x4 | 2x4 × 95 1/8" | 1 | crosscut | 0 / 1 | lbin-buy-treated-lumber-2x4-96-1 |
| `shed-plate-bottom-sides` (02f3cae6) | Storage Shed | Storage Shed treated bottom plate — sides | treated-lumber 2x4 | 2x4 × 88 1/8" | 2 | crosscut | 0 / 2 | lbin-buy-treated-lumber-2x4-96-2, lbin-buy-treated-lumber-2x4-96-3 |
| `shed-plate-bottom-front-l` (02f3cae6) | Storage Shed | Storage Shed treated bottom plate — front left of door | treated-lumber 2x4 | 2x4 × 28 5/8" | 1 | crosscut | 0 / 1 | lbin-buy-treated-lumber-2x4-96-4 |
| `shed-plate-bottom-front-r` (02f3cae6) | Storage Shed | Storage Shed treated bottom plate — front right of door | treated-lumber 2x4 | 2x4 × 28 5/8" | 1 | crosscut | 0 / 1 | lbin-buy-treated-lumber-2x4-96-4 |
| `shed-plate-top-fb` (02f3cae6) | Storage Shed | Storage Shed double top plate — front/back | lumber 2x4 | 2x4 × 95 1/8" | 4 | crosscut | 4 / 0 | lbin-inv-inv_6_yj2t-1, lbin-inv-inv_6_yj2t-2, lbin-inv-inv_6_yj2t-3, lbin-inv-inv_6_yj2t-4 |
| `shed-plate-top-sides` (02f3cae6) | Storage Shed | Storage Shed double top plate — sides | lumber 2x4 | 2x4 × 88 1/8" | 4 | crosscut | 0 / 4 | lbin-buy-lumber-2x4-96-22, lbin-buy-lumber-2x4-96-23, lbin-buy-lumber-2x4-96-24, lbin-buy-lumber-2x4-96-25 |
| `shed-studs-full` (02f3cae6) | Storage Shed | Storage Shed full-height wall studs & kings (2x4) | lumber 2x4 | 2x4 × 91 1/2" | 25 | crosscut | 4 / 21 | lbin-inv-inv_6_yj2t-5, lbin-inv-inv_6_yj2t-6, lbin-inv-inv_7_yn2f-1, lbin-inv-inv_7_yn2f-2, lbin-buy-lumber-2x4-96-1, lbin-buy-lumber-2x4-96-2, lbin-buy-lumber-2x4-96-3, lbin-buy-lumber-2x4-96-4, lbin-buy-lumber-2x4-96-5, lbin-buy-lumber-2x4-96-6, lbin-buy-lumber-2x4-96-7, lbin-buy-lumber-2x4-96-8, lbin-buy-lumber-2x4-96-9, lbin-buy-lumber-2x4-96-10, lbin-buy-lumber-2x4-96-11, lbin-buy-lumber-2x4-96-12, lbin-buy-lumber-2x4-96-13, lbin-buy-lumber-2x4-96-14, lbin-buy-lumber-2x4-96-15, lbin-buy-lumber-2x4-96-16, lbin-buy-lumber-2x4-96-17, lbin-buy-lumber-2x4-96-18, lbin-buy-lumber-2x4-96-19, lbin-buy-lumber-2x4-96-20, lbin-buy-lumber-2x4-96-21 |
| `shed-studs-jacks` (02f3cae6) | Storage Shed | Storage Shed door jack studs (2x4) | lumber 2x4 | 2x4 × 78 1/2" | 2 | crosscut | 0 / 2 | lbin-buy-lumber-2x4-96-26, lbin-buy-lumber-2x4-96-27 |
| `shed-studs-cripples` (02f3cae6) | Storage Shed | Storage Shed cripple studs above door header (2x4) | lumber 2x4 | 2x4 × 7 1/2" | 3 | crosscut | 3 / 0 | lbin-inv-inv_7_yn2f-1 |
| `shed-door-header` (02f3cae6) | Storage Shed | Storage Shed door header — double 2x6 | lumber 2x6 | 2x6 × 41" | 2 | crosscut | 0 / 2 | lbin-buy-lumber-2x6-96-14 |
| `shed-sheath-front-0` (02f3cae6) | Storage Shed | Storage Shed front wall sheathing 47.875 x 95.875 | osb 0.4375" | 47 7/8" × 95 7/8" | 2 | opening-cutout | 1 / 1 | bin-inv-inv_5_4gjz-1, bin-buy-sheet-osb-7-16-1 |
| `shed-sheath-back-1` (02f3cae6) | Storage Shed | Storage Shed back wall sheathing 47.875 x 95.875 | osb 0.4375" | 47 7/8" × 95 7/8" | 2 | none | 0 / 2 | bin-buy-sheet-osb-7-16-2, bin-buy-sheet-osb-7-16-3 |
| `shed-sheath-left-2` (02f3cae6) | Storage Shed | Storage Shed left wall sheathing 47.875 x 95.875 | osb 0.4375" | 47 7/8" × 95 7/8" | 2 | none | 0 / 2 | bin-buy-sheet-osb-7-16-4, bin-buy-sheet-osb-7-16-5 |
| `shed-sheath-right-3` (02f3cae6) | Storage Shed | Storage Shed right wall sheathing 47.875 x 95.875 | osb 0.4375" | 47 7/8" × 95 7/8" | 2 | none | 0 / 2 | bin-buy-sheet-osb-7-16-6, bin-buy-sheet-osb-7-16-7 |
| `shed-gable-blank-0` (02f3cae6) | Storage Shed | Storage Shed gable sheathing blank 47.875 x 11.891 (trim to triangle) | osb 0.4375" | 47 7/8" × 11 7/8" | 4 | crosscut, diagonal | 0 / 4 | bin-buy-sheet-osb-7-16-8, bin-buy-sheet-osb-7-16-9 |
| `shed-roof-panels` (02f3cae6) | Storage Shed | Storage Shed roof sheathing panel 61.847 (slope) x 47.875 (along ridge) | osb 0.4375" | 61 7/8" × 47 7/8" | 4 | crosscut | 0 / 4 | bin-buy-sheet-osb-7-16-8, bin-buy-sheet-osb-7-16-9, bin-buy-sheet-osb-7-16-10, bin-buy-sheet-osb-7-16-11 |
| `shed-rafters` (02f3cae6) | Storage Shed | Storage Shed roof rafters (2x6) | lumber 2x6 | 2x6 × 61 7/8" | 14 | crosscut | 1 / 13 | lbin-inv-inv_8_uhr2-2, lbin-buy-lumber-2x6-96-1, lbin-buy-lumber-2x6-96-2, lbin-buy-lumber-2x6-96-3, lbin-buy-lumber-2x6-96-4, lbin-buy-lumber-2x6-96-5, lbin-buy-lumber-2x6-96-6, lbin-buy-lumber-2x6-96-7, lbin-buy-lumber-2x6-96-8, lbin-buy-lumber-2x6-96-9, lbin-buy-lumber-2x6-96-10, lbin-buy-lumber-2x6-96-11, lbin-buy-lumber-2x6-96-12, lbin-buy-lumber-2x6-96-13 |
| `shed-ridge` (02f3cae6) | Storage Shed | Storage Shed ridge board (2x6) | lumber 2x6 | 2x6 × 94 1/2" | 1 | crosscut | 1 / 0 | lbin-inv-inv_8_uhr2-1 |
| `shed-door-jambs` (02f3cae6) | Storage Shed | Storage Shed door side trim / jamb boards (1x2) | lumber 1x2 | 1x2 × 80" | 2 | crosscut | 0 / 2 | lbin-buy-lumber-1x2-96-1, lbin-buy-lumber-1x2-96-2 |
| `shed-door-head-trim` (02f3cae6) | Storage Shed | Storage Shed door head trim (1x2) | lumber 1x2 | 1x2 × 39" | 1 | crosscut | 0 / 1 | lbin-buy-lumber-1x2-96-3 |

### Stock / sheet allocation summary

- **Stock: 3/4 in plywood, 4 x 8 (Rack A) #1** [inventory] — 48.000 × 96.000 in; used 4608.00 of 4608.00 sq in (100.0%); cut order: #1 Storage Shed floor deck panel 48 x 96 [48.000×96.000]
- **Stock: 3/4 in plywood, 4 x 8 (Rack A) #2** [inventory] — 48.000 × 96.000 in; used 4608.00 of 4608.00 sq in (100.0%); cut order: #1 Storage Shed floor deck panel 48 x 96 [48.000×96.000]
- **Stock: 7/16 in OSB sheathing, 4 x 8 (Rack B) #1** [inventory] — 47.875 × 95.875 in; used 4590.02 of 4590.02 sq in (100.0%); cut order: #1 Storage Shed front wall sheathing 47.875 x 95.875 [47.875×95.875]
- **Purchase: 7/16 in x 4 ft x 8 ft OSB sheathing #1** [purchase] — 47.875 × 95.875 in; used 4590.02 of 4590.02 sq in (100.0%); cut order: #1 Storage Shed front wall sheathing 47.875 x 95.875 [47.875×95.875]
- **Purchase: 7/16 in x 4 ft x 8 ft OSB sheathing #2** [purchase] — 47.875 × 95.875 in; used 4590.02 of 4590.02 sq in (100.0%); cut order: #1 Storage Shed back wall sheathing 47.875 x 95.875 [47.875×95.875]
- **Purchase: 7/16 in x 4 ft x 8 ft OSB sheathing #3** [purchase] — 47.875 × 95.875 in; used 4590.02 of 4590.02 sq in (100.0%); cut order: #1 Storage Shed back wall sheathing 47.875 x 95.875 [47.875×95.875]
- **Purchase: 7/16 in x 4 ft x 8 ft OSB sheathing #4** [purchase] — 47.875 × 95.875 in; used 4590.02 of 4590.02 sq in (100.0%); cut order: #1 Storage Shed left wall sheathing 47.875 x 95.875 [47.875×95.875]
- **Purchase: 7/16 in x 4 ft x 8 ft OSB sheathing #5** [purchase] — 47.875 × 95.875 in; used 4590.02 of 4590.02 sq in (100.0%); cut order: #1 Storage Shed left wall sheathing 47.875 x 95.875 [47.875×95.875]
- **Purchase: 7/16 in x 4 ft x 8 ft OSB sheathing #6** [purchase] — 47.875 × 95.875 in; used 4590.02 of 4590.02 sq in (100.0%); cut order: #1 Storage Shed right wall sheathing 47.875 x 95.875 [47.875×95.875]
- **Purchase: 7/16 in x 4 ft x 8 ft OSB sheathing #7** [purchase] — 47.875 × 95.875 in; used 4590.02 of 4590.02 sq in (100.0%); cut order: #1 Storage Shed right wall sheathing 47.875 x 95.875 [47.875×95.875]
- **Purchase: 7/16 in x 4 ft x 8 ft OSB sheathing #8** [purchase] — 47.875 × 95.875 in; used 4099.43 of 4590.02 sq in (89.3%); cut order: #1 Storage Shed roof sheathing panel 61.847 (slope) x 47.875 (along ridge) [47.875×61.847]; #2 Storage Shed gable sheathing blank 47.875 x 11.891 (trim to triangle) [47.875×11.891]; #3 Storage Shed gable sheathing blank 47.875 x 11.891 (trim to triangle) [47.875×11.891]
- **Purchase: 7/16 in x 4 ft x 8 ft OSB sheathing #9** [purchase] — 47.875 × 95.875 in; used 4099.43 of 4590.02 sq in (89.3%); cut order: #1 Storage Shed roof sheathing panel 61.847 (slope) x 47.875 (along ridge) [47.875×61.847]; #2 Storage Shed gable sheathing blank 47.875 x 11.891 (trim to triangle) [47.875×11.891]; #3 Storage Shed gable sheathing blank 47.875 x 11.891 (trim to triangle) [47.875×11.891]
- **Purchase: 7/16 in x 4 ft x 8 ft OSB sheathing #10** [purchase] — 47.875 × 95.875 in; used 2960.91 of 4590.02 sq in (64.5%); cut order: #1 Storage Shed roof sheathing panel 61.847 (slope) x 47.875 (along ridge) [47.875×61.847]
- **Purchase: 7/16 in x 4 ft x 8 ft OSB sheathing #11** [purchase] — 47.875 × 95.875 in; used 2960.91 of 4590.02 sq in (64.5%); cut order: #1 Storage Shed roof sheathing panel 61.847 (slope) x 47.875 (along ridge) [47.875×61.847]
- **Stock: Lumber 2x4 x 8 ft (Rack C) #1** [inventory] — 3.500 × 96.000 in; used 95.13 of 96.00 in (99.1%); leftover length 0.500 in; cut order: #1 Storage Shed double top plate — front/back 95.125 in
- **Stock: Lumber 2x4 x 8 ft (Rack C) #2** [inventory] — 3.500 × 96.000 in; used 95.13 of 96.00 in (99.1%); leftover length 0.500 in; cut order: #1 Storage Shed double top plate — front/back 95.125 in
- **Stock: Lumber 2x4 x 8 ft (Rack C) #3** [inventory] — 3.500 × 96.000 in; used 95.13 of 96.00 in (99.1%); leftover length 0.500 in; cut order: #1 Storage Shed double top plate — front/back 95.125 in
- **Stock: Lumber 2x4 x 8 ft (Rack C) #4** [inventory] — 3.500 × 96.000 in; used 95.13 of 96.00 in (99.1%); leftover length 0.500 in; cut order: #1 Storage Shed double top plate — front/back 95.125 in
- **Stock: Lumber 2x4 x 8 ft (Rack C) #5** [inventory] — 3.500 × 96.000 in; used 91.50 of 96.00 in (95.3%); leftover length 4.125 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in
- **Stock: Lumber 2x4 x 8 ft (Rack C) #6** [inventory] — 3.500 × 96.000 in; used 91.50 of 96.00 in (95.3%); leftover length 4.125 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in
- **Stock: Lumber 2x4 x 10 ft (Rack C) #1** [inventory] — 3.500 × 120.000 in; used 114.00 of 120.00 in (95.0%); leftover length 4.500 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in; #2 Storage Shed cripple studs above door header (2x4) 7.500 in; #3 Storage Shed cripple studs above door header (2x4) 7.500 in; #4 Storage Shed cripple studs above door header (2x4) 7.500 in
- **Stock: Lumber 2x4 x 10 ft (Rack C) #2** [inventory] — 3.500 × 120.000 in; used 91.50 of 120.00 in (76.3%); leftover length 28.125 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in
- **Stock: Lumber 2x6 x 8 ft (Rack C) #1** [inventory] — 5.500 × 96.000 in; used 94.50 of 96.00 in (98.4%); leftover length 1.125 in; cut order: #1 Storage Shed ridge board (2x6) 94.500 in
- **Stock: Lumber 2x6 x 8 ft (Rack C) #2** [inventory] — 5.500 × 96.000 in; used 61.85 of 96.00 in (64.4%); leftover length 33.778 in; cut order: #1 Storage Shed roof rafters (2x6) 61.847 in
- **Purchase: 4x4 x 10 ft ground-contact pressure-treated #1** [purchase] — 3.500 × 120.000 in; used 96.00 of 120.00 in (80.0%); leftover length 23.625 in; cut order: #1 Storage Shed 4x4 floor skids 96.000 in
- **Purchase: 4x4 x 10 ft ground-contact pressure-treated #2** [purchase] — 3.500 × 120.000 in; used 96.00 of 120.00 in (80.0%); leftover length 23.625 in; cut order: #1 Storage Shed 4x4 floor skids 96.000 in
- **Purchase: 4x4 x 10 ft ground-contact pressure-treated #3** [purchase] — 3.500 × 120.000 in; used 96.00 of 120.00 in (80.0%); leftover length 23.625 in; cut order: #1 Storage Shed 4x4 floor skids 96.000 in
- **Purchase: 2x6 x 10 ft lumber #1** [purchase] — 5.500 × 120.000 in; used 96.00 of 120.00 in (80.0%); leftover length 23.625 in; cut order: #1 Storage Shed floor joists (2x6) 96.000 in
- **Purchase: 2x6 x 10 ft lumber #2** [purchase] — 5.500 × 120.000 in; used 96.00 of 120.00 in (80.0%); leftover length 23.625 in; cut order: #1 Storage Shed floor joists (2x6) 96.000 in
- **Purchase: 2x6 x 10 ft lumber #3** [purchase] — 5.500 × 120.000 in; used 96.00 of 120.00 in (80.0%); leftover length 23.625 in; cut order: #1 Storage Shed floor joists (2x6) 96.000 in
- **Purchase: 2x6 x 10 ft lumber #4** [purchase] — 5.500 × 120.000 in; used 96.00 of 120.00 in (80.0%); leftover length 23.625 in; cut order: #1 Storage Shed floor joists (2x6) 96.000 in
- **Purchase: 2x6 x 10 ft lumber #5** [purchase] — 5.500 × 120.000 in; used 96.00 of 120.00 in (80.0%); leftover length 23.625 in; cut order: #1 Storage Shed floor joists (2x6) 96.000 in
- **Purchase: 2x6 x 10 ft lumber #6** [purchase] — 5.500 × 120.000 in; used 96.00 of 120.00 in (80.0%); leftover length 23.625 in; cut order: #1 Storage Shed floor joists (2x6) 96.000 in
- **Purchase: 2x6 x 10 ft lumber #7** [purchase] — 5.500 × 120.000 in; used 96.00 of 120.00 in (80.0%); leftover length 23.625 in; cut order: #1 Storage Shed floor joists (2x6) 96.000 in
- **Purchase: 2x4 x 8 ft ground-contact pressure-treated #1** [purchase] — 3.500 × 96.000 in; used 95.13 of 96.00 in (99.1%); leftover length 0.500 in; cut order: #1 Storage Shed treated bottom plate — back 95.125 in
- **Purchase: 2x4 x 8 ft lumber #1** [purchase] — 3.500 × 96.000 in; used 91.50 of 96.00 in (95.3%); leftover length 4.125 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in
- **Purchase: 2x4 x 8 ft lumber #2** [purchase] — 3.500 × 96.000 in; used 91.50 of 96.00 in (95.3%); leftover length 4.125 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in
- **Purchase: 2x4 x 8 ft lumber #3** [purchase] — 3.500 × 96.000 in; used 91.50 of 96.00 in (95.3%); leftover length 4.125 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in
- **Purchase: 2x4 x 8 ft lumber #4** [purchase] — 3.500 × 96.000 in; used 91.50 of 96.00 in (95.3%); leftover length 4.125 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in
- **Purchase: 2x4 x 8 ft lumber #5** [purchase] — 3.500 × 96.000 in; used 91.50 of 96.00 in (95.3%); leftover length 4.125 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in
- **Purchase: 2x4 x 8 ft lumber #6** [purchase] — 3.500 × 96.000 in; used 91.50 of 96.00 in (95.3%); leftover length 4.125 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in
- **Purchase: 2x4 x 8 ft lumber #7** [purchase] — 3.500 × 96.000 in; used 91.50 of 96.00 in (95.3%); leftover length 4.125 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in
- **Purchase: 2x4 x 8 ft lumber #8** [purchase] — 3.500 × 96.000 in; used 91.50 of 96.00 in (95.3%); leftover length 4.125 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in
- **Purchase: 2x4 x 8 ft lumber #9** [purchase] — 3.500 × 96.000 in; used 91.50 of 96.00 in (95.3%); leftover length 4.125 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in
- **Purchase: 2x4 x 8 ft lumber #10** [purchase] — 3.500 × 96.000 in; used 91.50 of 96.00 in (95.3%); leftover length 4.125 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in
- **Purchase: 2x4 x 8 ft lumber #11** [purchase] — 3.500 × 96.000 in; used 91.50 of 96.00 in (95.3%); leftover length 4.125 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in
- **Purchase: 2x4 x 8 ft lumber #12** [purchase] — 3.500 × 96.000 in; used 91.50 of 96.00 in (95.3%); leftover length 4.125 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in
- **Purchase: 2x4 x 8 ft lumber #13** [purchase] — 3.500 × 96.000 in; used 91.50 of 96.00 in (95.3%); leftover length 4.125 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in
- **Purchase: 2x4 x 8 ft lumber #14** [purchase] — 3.500 × 96.000 in; used 91.50 of 96.00 in (95.3%); leftover length 4.125 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in
- **Purchase: 2x4 x 8 ft lumber #15** [purchase] — 3.500 × 96.000 in; used 91.50 of 96.00 in (95.3%); leftover length 4.125 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in
- **Purchase: 2x4 x 8 ft lumber #16** [purchase] — 3.500 × 96.000 in; used 91.50 of 96.00 in (95.3%); leftover length 4.125 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in
- **Purchase: 2x4 x 8 ft lumber #17** [purchase] — 3.500 × 96.000 in; used 91.50 of 96.00 in (95.3%); leftover length 4.125 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in
- **Purchase: 2x4 x 8 ft lumber #18** [purchase] — 3.500 × 96.000 in; used 91.50 of 96.00 in (95.3%); leftover length 4.125 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in
- **Purchase: 2x4 x 8 ft lumber #19** [purchase] — 3.500 × 96.000 in; used 91.50 of 96.00 in (95.3%); leftover length 4.125 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in
- **Purchase: 2x4 x 8 ft lumber #20** [purchase] — 3.500 × 96.000 in; used 91.50 of 96.00 in (95.3%); leftover length 4.125 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in
- **Purchase: 2x4 x 8 ft lumber #21** [purchase] — 3.500 × 96.000 in; used 91.50 of 96.00 in (95.3%); leftover length 4.125 in; cut order: #1 Storage Shed full-height wall studs & kings (2x4) 91.500 in
- **Purchase: 2x4 x 8 ft ground-contact pressure-treated #2** [purchase] — 3.500 × 96.000 in; used 88.13 of 96.00 in (91.8%); leftover length 7.500 in; cut order: #1 Storage Shed treated bottom plate — sides 88.125 in
- **Purchase: 2x4 x 8 ft ground-contact pressure-treated #3** [purchase] — 3.500 × 96.000 in; used 88.13 of 96.00 in (91.8%); leftover length 7.500 in; cut order: #1 Storage Shed treated bottom plate — sides 88.125 in
- **Purchase: 2x4 x 8 ft lumber #22** [purchase] — 3.500 × 96.000 in; used 88.13 of 96.00 in (91.8%); leftover length 7.500 in; cut order: #1 Storage Shed double top plate — sides 88.125 in
- **Purchase: 2x4 x 8 ft lumber #23** [purchase] — 3.500 × 96.000 in; used 88.13 of 96.00 in (91.8%); leftover length 7.500 in; cut order: #1 Storage Shed double top plate — sides 88.125 in
- **Purchase: 2x4 x 8 ft lumber #24** [purchase] — 3.500 × 96.000 in; used 88.13 of 96.00 in (91.8%); leftover length 7.500 in; cut order: #1 Storage Shed double top plate — sides 88.125 in
- **Purchase: 2x4 x 8 ft lumber #25** [purchase] — 3.500 × 96.000 in; used 88.13 of 96.00 in (91.8%); leftover length 7.500 in; cut order: #1 Storage Shed double top plate — sides 88.125 in
- **Purchase: 1x2 x 8 ft lumber #1** [purchase] — 1.500 × 96.000 in; used 80.00 of 96.00 in (83.3%); leftover length 15.625 in; cut order: #1 Storage Shed door side trim / jamb boards (1x2) 80.000 in
- **Purchase: 1x2 x 8 ft lumber #2** [purchase] — 1.500 × 96.000 in; used 80.00 of 96.00 in (83.3%); leftover length 15.625 in; cut order: #1 Storage Shed door side trim / jamb boards (1x2) 80.000 in
- **Purchase: 2x4 x 8 ft lumber #26** [purchase] — 3.500 × 96.000 in; used 78.50 of 96.00 in (81.8%); leftover length 17.125 in; cut order: #1 Storage Shed door jack studs (2x4) 78.500 in
- **Purchase: 2x4 x 8 ft lumber #27** [purchase] — 3.500 × 96.000 in; used 78.50 of 96.00 in (81.8%); leftover length 17.125 in; cut order: #1 Storage Shed door jack studs (2x4) 78.500 in
- **Purchase: 2x6 x 8 ft lumber #1** [purchase] — 5.500 × 96.000 in; used 61.85 of 96.00 in (64.4%); leftover length 33.778 in; cut order: #1 Storage Shed roof rafters (2x6) 61.847 in
- **Purchase: 2x6 x 8 ft lumber #2** [purchase] — 5.500 × 96.000 in; used 61.85 of 96.00 in (64.4%); leftover length 33.778 in; cut order: #1 Storage Shed roof rafters (2x6) 61.847 in
- **Purchase: 2x6 x 8 ft lumber #3** [purchase] — 5.500 × 96.000 in; used 61.85 of 96.00 in (64.4%); leftover length 33.778 in; cut order: #1 Storage Shed roof rafters (2x6) 61.847 in
- **Purchase: 2x6 x 8 ft lumber #4** [purchase] — 5.500 × 96.000 in; used 61.85 of 96.00 in (64.4%); leftover length 33.778 in; cut order: #1 Storage Shed roof rafters (2x6) 61.847 in
- **Purchase: 2x6 x 8 ft lumber #5** [purchase] — 5.500 × 96.000 in; used 61.85 of 96.00 in (64.4%); leftover length 33.778 in; cut order: #1 Storage Shed roof rafters (2x6) 61.847 in
- **Purchase: 2x6 x 8 ft lumber #6** [purchase] — 5.500 × 96.000 in; used 61.85 of 96.00 in (64.4%); leftover length 33.778 in; cut order: #1 Storage Shed roof rafters (2x6) 61.847 in
- **Purchase: 2x6 x 8 ft lumber #7** [purchase] — 5.500 × 96.000 in; used 61.85 of 96.00 in (64.4%); leftover length 33.778 in; cut order: #1 Storage Shed roof rafters (2x6) 61.847 in
- **Purchase: 2x6 x 8 ft lumber #8** [purchase] — 5.500 × 96.000 in; used 61.85 of 96.00 in (64.4%); leftover length 33.778 in; cut order: #1 Storage Shed roof rafters (2x6) 61.847 in
- **Purchase: 2x6 x 8 ft lumber #9** [purchase] — 5.500 × 96.000 in; used 61.85 of 96.00 in (64.4%); leftover length 33.778 in; cut order: #1 Storage Shed roof rafters (2x6) 61.847 in
- **Purchase: 2x6 x 8 ft lumber #10** [purchase] — 5.500 × 96.000 in; used 61.85 of 96.00 in (64.4%); leftover length 33.778 in; cut order: #1 Storage Shed roof rafters (2x6) 61.847 in
- **Purchase: 2x6 x 8 ft lumber #11** [purchase] — 5.500 × 96.000 in; used 61.85 of 96.00 in (64.4%); leftover length 33.778 in; cut order: #1 Storage Shed roof rafters (2x6) 61.847 in
- **Purchase: 2x6 x 8 ft lumber #12** [purchase] — 5.500 × 96.000 in; used 61.85 of 96.00 in (64.4%); leftover length 33.778 in; cut order: #1 Storage Shed roof rafters (2x6) 61.847 in
- **Purchase: 2x6 x 8 ft lumber #13** [purchase] — 5.500 × 96.000 in; used 61.85 of 96.00 in (64.4%); leftover length 33.778 in; cut order: #1 Storage Shed roof rafters (2x6) 61.847 in
- **Purchase: 2x6 x 8 ft lumber #14** [purchase] — 5.500 × 96.000 in; used 82.00 of 96.00 in (85.4%); leftover length 13.250 in; cut order: #1 Storage Shed door header — double 2x6 41.000 in; #2 Storage Shed door header — double 2x6 41.000 in
- **Purchase: 1x2 x 8 ft lumber #3** [purchase] — 1.500 × 96.000 in; used 39.00 of 96.00 in (40.6%); leftover length 56.625 in; cut order: #1 Storage Shed door head trim (1x2) 39.000 in
- **Purchase: 2x4 x 8 ft ground-contact pressure-treated #4** [purchase] — 3.500 × 96.000 in; used 57.13 of 96.00 in (59.5%); leftover length 38.125 in; cut order: #1 Storage Shed treated bottom plate — front left of door 28.563 in; #2 Storage Shed treated bottom plate — front right of door 28.563 in

### Material sourcing ledger (every cut part and hardware line resolves to stock, owned, or purchase)

| Part / module | Description | Qty | Stock | Purchase | Purchase item / stock regions |
|---|---|---:|---:|---:|---|
| Storage Shed | Storage Shed 4x4 floor skids | 3 | 0 | 3 | treated-lumber-4x4-120; lbin-buy-treated-lumber-4x4-120-1, lbin-buy-treated-lumber-4x4-120-2 (+1) |
| Storage Shed | Storage Shed floor joists (2x6) | 7 | 0 | 7 | lumber-2x6-120; lbin-buy-lumber-2x6-120-1, lbin-buy-lumber-2x6-120-2 (+5) |
| Storage Shed | Storage Shed floor deck panel 48 x 96 | 2 | 2 | 0 | sheet-plywood-3-4; bin-inv-inv_1_lpg8-1, bin-inv-inv_1_lpg8-2 |
| Storage Shed | Storage Shed treated bottom plate — back | 1 | 0 | 1 | treated-lumber-2x4-96; lbin-buy-treated-lumber-2x4-96-1 |
| Storage Shed | Storage Shed treated bottom plate — sides | 2 | 0 | 2 | treated-lumber-2x4-96; lbin-buy-treated-lumber-2x4-96-2, lbin-buy-treated-lumber-2x4-96-3 |
| Storage Shed | Storage Shed treated bottom plate — front left of door | 1 | 0 | 1 | treated-lumber-2x4-96; lbin-buy-treated-lumber-2x4-96-4 |
| Storage Shed | Storage Shed treated bottom plate — front right of door | 1 | 0 | 1 | treated-lumber-2x4-96; lbin-buy-treated-lumber-2x4-96-4 |
| Storage Shed | Storage Shed double top plate — front/back | 4 | 4 | 0 | lumber-2x4-96; lbin-inv-inv_6_yj2t-1, lbin-inv-inv_6_yj2t-2 (+2) |
| Storage Shed | Storage Shed double top plate — sides | 4 | 0 | 4 | lumber-2x4-96; lbin-buy-lumber-2x4-96-22, lbin-buy-lumber-2x4-96-23 (+2) |
| Storage Shed | Storage Shed full-height wall studs & kings (2x4) | 25 | 4 | 21 | lumber-2x4-96; lbin-inv-inv_6_yj2t-5, lbin-inv-inv_6_yj2t-6 (+23) |
| Storage Shed | Storage Shed door jack studs (2x4) | 2 | 0 | 2 | lumber-2x4-96; lbin-buy-lumber-2x4-96-26, lbin-buy-lumber-2x4-96-27 |
| Storage Shed | Storage Shed cripple studs above door header (2x4) | 3 | 3 | 0 | lumber-2x4-96; lbin-inv-inv_7_yn2f-1 |
| Storage Shed | Storage Shed door header — double 2x6 | 2 | 0 | 2 | lumber-2x6-96; lbin-buy-lumber-2x6-96-14 |
| Storage Shed | Storage Shed front wall sheathing 47.875 x 95.875 | 2 | 1 | 1 | sheet-osb-7-16; bin-inv-inv_5_4gjz-1, bin-buy-sheet-osb-7-16-1 |
| Storage Shed | Storage Shed back wall sheathing 47.875 x 95.875 | 2 | 0 | 2 | sheet-osb-7-16; bin-buy-sheet-osb-7-16-2, bin-buy-sheet-osb-7-16-3 |
| Storage Shed | Storage Shed left wall sheathing 47.875 x 95.875 | 2 | 0 | 2 | sheet-osb-7-16; bin-buy-sheet-osb-7-16-4, bin-buy-sheet-osb-7-16-5 |
| Storage Shed | Storage Shed right wall sheathing 47.875 x 95.875 | 2 | 0 | 2 | sheet-osb-7-16; bin-buy-sheet-osb-7-16-6, bin-buy-sheet-osb-7-16-7 |
| Storage Shed | Storage Shed gable sheathing blank 47.875 x 11.891 (trim to triangle) | 4 | 0 | 4 | sheet-osb-7-16; bin-buy-sheet-osb-7-16-8, bin-buy-sheet-osb-7-16-9 |
| Storage Shed | Storage Shed roof sheathing panel 61.847 (slope) x 47.875 (along ridge) | 4 | 0 | 4 | sheet-osb-7-16; bin-buy-sheet-osb-7-16-8, bin-buy-sheet-osb-7-16-9 (+2) |
| Storage Shed | Storage Shed roof rafters (2x6) | 14 | 1 | 13 | lumber-2x6-96; lbin-inv-inv_8_uhr2-2, lbin-buy-lumber-2x6-96-1 (+12) |
| Storage Shed | Storage Shed ridge board (2x6) | 1 | 1 | 0 | lumber-2x6-96; lbin-inv-inv_8_uhr2-1 |
| Storage Shed | Storage Shed door side trim / jamb boards (1x2) | 2 | 0 | 2 | lumber-1x2-96; lbin-buy-lumber-1x2-96-1, lbin-buy-lumber-1x2-96-2 |
| Storage Shed | Storage Shed door head trim (1x2) | 1 | 0 | 1 | lumber-1x2-96; lbin-buy-lumber-1x2-96-3 |

| Hardware / item requirement | Needed | From stock | Owned qty applied | Still to buy | Unit | Supplies |
|---|---:|---:|---:|---:|---|---|
| Architectural shingles, 1 bundle (approx. 33.3 sq ft cover) | 3 | 0 | 0 | 3 | bundle | Architectural shingles for Storage Shed (82.5 sq ft + 10%) (Storage Shed) |
| Roofing underlayment / felt, 1 roll (approx. 400 sq ft cover) | 1 | 0 | 0 | 1 | roll | Roofing underlayment for Storage Shed (Storage Shed) |
| Drip edge, 10 ft stick | 4 | 0 | 0 | 4 | each | Drip edge for Storage Shed (439 in) (Storage Shed) |
| Exterior paintable sealant, 10 oz tube | 2 | 0 | 0 | 2 | tube | Exterior sealant for Storage Shed (Storage Shed) |
| Interior wood glue, 16 oz | 1 | 1 | 0 | 0 | bottle | Exterior-rated wood glue / adhesive for Storage Shed wall plates and trim (confi |
| 8d ring-shank sheathing nails, 1 lb (sample estimate, approx. 90 nails) | 12 | 0 | 0 | 12 | box | Sheathing nails (8d ring-shank, 1 lb ≈ 90): 1068 planned fasteners for wall/gabl |
| Roofing nails, 1 lb (sample estimate, approx. 150 nails) | 3 | 0 | 0 | 3 | box | Roofing nails (1 lb ≈ 150): 357 planned nails = 3 bundle(s) × ~27 shingles/bundl |
| Exterior coated construction screws, 5 lb box (1-5/8 in and 2-1/2 in as listed) | 1 | 1 | 0 | 0 | box | Exterior coated construction screws, 5 lb box (≈350 screws planning): 72 planned |
| Structural / ledger screws, 50 ct (length per connection) | 1 | 0 | 0 | 1 | box | Structural / ledger screws, 50 ct (planning): 42 screws = 21 floor-joist × skid  |
| 16d common framing nails, 1 lb (sample estimate, approx. 50 nails) | 3 | 0 | 0 | 3 | box | 16d common framing nails, 1 lb (≈50 nails planning): 140 planned nails for wall  |
| 10d common nails, 1 lb (sample estimate, approx. 65 nails) | 1 | 0 | 0 | 1 | box | 10d common nails, 1 lb (≈65 nails planning, PROVISIONAL): 56 planned nails for 1 |
| 36 x 80 in exterior shed door (slab or prehung — confirm handing and jamb) | 1 | 0 | 0 | 1 | each | 36 x 80 in exterior shed door for Storage Shed (Storage Shed) |
| Exterior utility hinge pair | 1 | 0 | 0 | 1 | pair | Exterior door hinges for Storage Shed (Storage Shed) |
| Zinc hasp latch | 1 | 0 | 0 | 1 | each | Door hasp/latch for Storage Shed (Storage Shed) |
| Utility handle, 4 in | 1 | 0 | 0 | 1 | each | Door pull for Storage Shed (Storage Shed) |
| 4 in x 50 ft self-adhesive flashing tape | 1 | 0 | 0 | 1 | roll | Flashing tape / sill protection allowance for Storage Shed (Storage Shed) |
| Exterior lap siding allowance, 32 sq ft cover per bundled panel/kit (estimate) | 9 | 0 | 0 | 9 | bundle | Envelope layer "Exterior lap siding / cladding (ventilated rainscreen finish)" — |
| Weather-resistive barrier / housewrap roll, 3 ft x 100 ft (300 sq ft nominal) | 1 | 0 | 0 | 1 | roll | Envelope layer "Weather-resistive barrier / drainage plane" — 233.7 sq ft × 1.15 |
| Mineral-wool batt insulation, R-15, 3.5 in thick (approx. 88 sq ft bag) | 3 | 0 | 0 | 3 | bag | Envelope layer "Mineral-wool cavity insulation, 3.5 in (2x4 cavity)" — 233.7 sq  |
| Air-barrier / vapor-retarding membrane roll, approx. 400 sq ft nominal | 3 | 0 | 0 | 3 | roll | Envelope layer "Interior air barrier & vapor-retarding membrane" — 233.7 sq ft ×; Envelope layer "Interior ceiling air barrier & vapor-retarding membrane" — 82.5 ; Envelope layer "Under-floor air barrier / ground-cover membrane" — 64.0 sq ft ×  |
| Interior 1/2 in plywood wall/ceiling finish panel, 32 sq ft (4 x 8 ft nominal) | 12 | 0 | 0 | 12 | sheet | Envelope layer "Interior 1/2 in plywood wall finish" — 233.7 sq ft × 1.10 waste/; Envelope layer "Interior 1/2 in plywood ceiling finish" — 82.5 sq ft × 1.12 wast |
| Mineral-wool batt insulation, R-23, 5.5 in thick (approx. 88 sq ft bag) | 3 | 0 | 0 | 3 | bag | Envelope layer "Mineral-wool cavity insulation, 5.5 in (2x6 rafter cavity)" — 82; Envelope layer "Mineral-wool floor insulation, 5.5 in (2x6 joist cavity)" — 64.0 |

### Rejected / skipped stock — compatibility is checked BEFORE best-fit optimization

Cheap or tempting stock is deliberately rejected when material, actual section/thickness, length, grade, treatment, exposure or strength axis is incompatible. A larger profile is never silently ripped/planed; that requires an explicit resaw transformation with tool, kerf and remnant plan.

| Skipped stock copy | Kind | Reason | Affected cut units |
|---|---|---|---|
| Stock: 1/2 in plywood, 4 x 8 (Rack A) #1 (inv_2_ifpn#1) | sheet | thickness 0.5 in differs from required 0.75 in | 2 unit(s) |
| Stock: 1/4 in plywood, 4 x 8 (Rack A) #1 (inv_3_0vxz#1) | sheet | thickness 0.25 in differs from required 0.75 in | 2 unit(s) |
| Stock: 3/4 in exterior plywood, 4 x 8 (Rack A) #1 (inv_4_etss#1) | sheet | sheet material mismatch: required plywood, candidate is plywood-ext | 2 unit(s) |
| Stock: 7/16 in OSB sheathing, 4 x 8 (Rack B) #1 (inv_5_4gjz#1) | sheet | sheet material mismatch: required plywood, candidate is osb; thickness 0.438 in differs from required 0.75 in; part 48 x 96 in does not fit 47.875 x 95.875 in stock with grain-locked orientation (rotation not allowed) | 2 unit(s) |
| Stock: 3/4 in plywood, 4 x 8 (Rack A) #1 (inv_1_lpg8#1) | sheet | sheet material mismatch: required osb, candidate is plywood; thickness 0.75 in differs from required 0.438 in | 16 unit(s) |
| Stock: 3/4 in plywood, 4 x 8 (Rack A) #2 (inv_1_lpg8#2) | sheet | sheet material mismatch: required osb, candidate is plywood; thickness 0.75 in differs from required 0.438 in | 16 unit(s) |
| Stock: 1/2 in plywood, 4 x 8 (Rack A) #1 (inv_2_ifpn#1) | sheet | sheet material mismatch: required osb, candidate is plywood; thickness 0.5 in differs from required 0.438 in | 16 unit(s) |
| Stock: 1/4 in plywood, 4 x 8 (Rack A) #1 (inv_3_0vxz#1) | sheet | sheet material mismatch: required osb, candidate is plywood; thickness 0.25 in differs from required 0.438 in | 16 unit(s) |
| Stock: 3/4 in exterior plywood, 4 x 8 (Rack A) #1 (inv_4_etss#1) | sheet | sheet material mismatch: required osb, candidate is plywood-ext; thickness 0.75 in differs from required 0.438 in | 16 unit(s) |
| Stock: Lumber 2x4 x 8 ft (Rack C) #1 (inv_6_yj2t#1) | linear | material mismatch: required treated-lumber, candidate is lumber; cross-section 1.5 x 3.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Lumber 2x4 x 8 ft (Rack C) #2 (inv_6_yj2t#2) | linear | material mismatch: required treated-lumber, candidate is lumber; cross-section 1.5 x 3.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Lumber 2x4 x 8 ft (Rack C) #3 (inv_6_yj2t#3) | linear | material mismatch: required treated-lumber, candidate is lumber; cross-section 1.5 x 3.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Lumber 2x4 x 8 ft (Rack C) #4 (inv_6_yj2t#4) | linear | material mismatch: required treated-lumber, candidate is lumber; cross-section 1.5 x 3.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Lumber 2x4 x 8 ft (Rack C) #5 (inv_6_yj2t#5) | linear | material mismatch: required treated-lumber, candidate is lumber; cross-section 1.5 x 3.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Lumber 2x4 x 8 ft (Rack C) #6 (inv_6_yj2t#6) | linear | material mismatch: required treated-lumber, candidate is lumber; cross-section 1.5 x 3.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Lumber 2x4 x 10 ft (Rack C) #1 (inv_7_yn2f#1) | linear | material mismatch: required treated-lumber, candidate is lumber; cross-section 1.5 x 3.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Lumber 2x4 x 10 ft (Rack C) #2 (inv_7_yn2f#2) | linear | material mismatch: required treated-lumber, candidate is lumber; cross-section 1.5 x 3.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Lumber 2x6 x 8 ft (Rack C) #1 (inv_8_uhr2#1) | linear | material mismatch: required treated-lumber, candidate is lumber; cross-section 1.5 x 5.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Lumber 2x6 x 8 ft (Rack C) #2 (inv_8_uhr2#2) | linear | material mismatch: required treated-lumber, candidate is lumber; cross-section 1.5 x 5.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Lumber 2x2 x 8 ft (Rack C) #1 (inv_9_dp8g#1) | linear | material mismatch: required treated-lumber, candidate is lumber; cross-section 1.5 x 1.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Lumber 2x2 x 8 ft (Rack C) #2 (inv_9_dp8g#2) | linear | material mismatch: required treated-lumber, candidate is lumber; cross-section 1.5 x 1.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Lumber 2x2 x 8 ft (Rack C) #3 (inv_9_dp8g#3) | linear | material mismatch: required treated-lumber, candidate is lumber; cross-section 1.5 x 1.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Lumber 2x2 x 8 ft (Rack C) #4 (inv_9_dp8g#4) | linear | material mismatch: required treated-lumber, candidate is lumber; cross-section 1.5 x 1.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Lumber 1x4 x 8 ft (Rack C) #1 (inv_a_n2lr#1) | linear | material mismatch: required treated-lumber, candidate is lumber; cross-section 0.75 x 3.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Lumber 1x4 x 8 ft (Rack C) #2 (inv_a_n2lr#2) | linear | material mismatch: required treated-lumber, candidate is lumber; cross-section 0.75 x 3.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Lumber 1x6 x 8 ft (Rack C) #1 (inv_b_im1q#1) | linear | material mismatch: required treated-lumber, candidate is lumber; cross-section 0.75 x 5.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Cedar 1x6 x 8 ft (Rack D) #1 (inv_d_gs9j#1) | linear | material mismatch: required treated-lumber, candidate is cedar; cross-section 0.75 x 5.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Cedar 1x6 x 8 ft (Rack D) #2 (inv_d_gs9j#2) | linear | material mismatch: required treated-lumber, candidate is cedar; cross-section 0.75 x 5.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Cedar 1x6 x 8 ft (Rack D) #3 (inv_d_gs9j#3) | linear | material mismatch: required treated-lumber, candidate is cedar; cross-section 0.75 x 5.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Cedar 1x6 x 8 ft (Rack D) #4 (inv_d_gs9j#4) | linear | material mismatch: required treated-lumber, candidate is cedar; cross-section 0.75 x 5.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Cedar 1x6 x 8 ft (Rack D) #5 (inv_d_gs9j#5) | linear | material mismatch: required treated-lumber, candidate is cedar; cross-section 0.75 x 5.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Cedar 1x6 x 8 ft (Rack D) #6 (inv_d_gs9j#6) | linear | material mismatch: required treated-lumber, candidate is cedar; cross-section 0.75 x 5.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Cedar 1x4 x 8 ft (Rack D) #1 (inv_e_oyob#1) | linear | material mismatch: required treated-lumber, candidate is cedar; cross-section 0.75 x 3.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Cedar 1x4 x 8 ft (Rack D) #2 (inv_e_oyob#2) | linear | material mismatch: required treated-lumber, candidate is cedar; cross-section 0.75 x 3.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Cedar 1x4 x 8 ft (Rack D) #3 (inv_e_oyob#3) | linear | material mismatch: required treated-lumber, candidate is cedar; cross-section 0.75 x 3.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Cedar 1x4 x 8 ft (Rack D) #4 (inv_e_oyob#4) | linear | material mismatch: required treated-lumber, candidate is cedar; cross-section 0.75 x 3.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Cedar 2x2 x 8 ft (Rack D) #1 (inv_f_wm6x#1) | linear | material mismatch: required treated-lumber, candidate is cedar; cross-section 1.5 x 1.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Cedar 2x2 x 8 ft (Rack D) #2 (inv_f_wm6x#2) | linear | material mismatch: required treated-lumber, candidate is cedar; cross-section 1.5 x 1.5 in is smaller than required 3.5 x 3.5 in | 3 unit(s) |
| Stock: Lumber 2x4 x 8 ft (Rack C) #1 (inv_6_yj2t#1) | linear | cross-section 1.5 x 3.5 in is smaller than required 1.5 x 5.5 in | 24 unit(s) |
| Stock: Lumber 2x4 x 8 ft (Rack C) #2 (inv_6_yj2t#2) | linear | cross-section 1.5 x 3.5 in is smaller than required 1.5 x 5.5 in | 24 unit(s) |
| … 286 more rejected stock/part combinations | | See analysis.json allocationRejections | |

_Stock-covered parts that need no purchase (for example floor deck panels cut from shop plywood) are listed above and in the cut list. A single purchase line for 1 board/package can cover multiple units after shop stock is consumed (for example 3 skids = 2 from stock + 1 bought); read the Stock and Purchase columns together before assuming an omission._

## One-trip shopping list (draft)

Store preference: **Lowe's — set your local store**. Supplier catalog entries default to Lowe's sample estimates. Contingency 10% and tax 0% are shown separately. **No live stock availability is claimed.**

### Building Materials

- [ ] **4 in x 50 ft self-adhesive flashing tape** — buy **1 × roll** (pack qty 1; 1 roll), needed 1 roll; unit price $21.98 (estimate), extended **$21.98**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=4%20in%20x%2050%20ft%20self-adhesive%20flashing%20tape
  - Supplies: Flashing tape / sill protection allowance for Storage Shed (Storage Shed) ×1
  - Used by modules: Storage Shed
  - Notes: Sill sealer / flashing allowance.
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **Air-barrier / vapor-retarding membrane roll, approx. 400 sq ft nominal** — buy **3 × roll** (pack qty 1; 3 rolls), needed 3 rolls; unit price $95.00 (estimate), extended **$285.00**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=Air-barrier%20%2F%20vapor-retarding%20membrane%20roll%2C%20approx.%20400%20sq%20ft%20nominal
  - Supplies: Envelope layer "Interior air barrier & vapor-retarding membrane" — 233.7 sq ft × 1.18 waste/laps ÷ 400 sq ft per unit = 1 unit(s). Confirm product coverage, seams/tape and substrate compatibility. (Building envelope) ×1; Envelope layer "Interior ceiling air barrier & vapor-retarding membrane" — 82.5 sq ft × 1.18 waste/laps ÷ 400 sq ft per unit = 1 unit(s). Confirm product coverage, seams/tape and substrate compatibility. (Building envelope) ×1; Envelope layer "Under-floor air barrier / ground-cover membrane" — 64.0 sq ft × 1.15 waste/laps ÷ 400 sq ft per unit = 1 unit(s). Confirm product coverage, seams/tape and substrate compatibility. (Building envelope) ×1
  - Used by modules: Building envelope
  - Notes: Sample catalog estimate (not live stock). Variable-permeance/Class II screening allowance only; no single vapor barrier suits every climate. Confirm product permeance, seam tape and continuity details.
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **Architectural shingles, 1 bundle (approx. 33.3 sq ft cover)** — buy **3 × bundle** (pack qty 1; 3 bundles), needed 3 bundles; unit price $38.00 (estimate), extended **$114.00**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=Architectural%20shingles%2C%201%20bundle%20(approx.%2033.3%20sq%20ft%20cover)
  - Supplies: Architectural shingles for Storage Shed (82.5 sq ft + 10%) (Storage Shed) ×3
  - Used by modules: Storage Shed
  - Notes: Bundle count is computed with waste and rounded up. Confirm shingle line coverage and starter/ridge requirements.
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **Drip edge, 10 ft stick** — buy **4 × each** (pack qty 1; 4 eachs), needed 4 eachs; unit price $12.00 (estimate), extended **$48.00**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=Drip%20edge%2C%2010%20ft%20stick
  - Supplies: Drip edge for Storage Shed (439 in) (Storage Shed) ×4
  - Used by modules: Storage Shed
  - Notes: Sample catalog estimate (not live stock)
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **Exterior lap siding allowance, 32 sq ft cover per bundled panel/kit (estimate)** — buy **9 × bundle** (pack qty 1; 9 bundles), needed 9 bundles; unit price $42.00 (estimate), extended **$378.00**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=Exterior%20lap%20siding%20allowance%2C%2032%20sq%20ft%20cover%20per%20bundled%20panel%2Fkit%20(estimate)
  - Supplies: Envelope layer "Exterior lap siding / cladding (ventilated rainscreen finish)" — 233.7 sq ft × 1.12 waste/laps ÷ 32 sq ft per unit = 9 unit(s). Confirm product coverage, seams/tape and substrate compatibility. (Building envelope) ×9
  - Used by modules: Building envelope
  - Notes: Sample catalog estimate (not live stock). Not a specific product or fire/weather rating. Confirm cladding product, WRB compatibility, fastener schedule and clearances.
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **Mineral-wool batt insulation, R-15, 3.5 in thick (approx. 88 sq ft bag)** — buy **3 × bag** (pack qty 1; 3 bags), needed 3 bags; unit price $68.00 (estimate), extended **$204.00**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=Mineral-wool%20batt%20insulation%2C%20R-15%2C%203.5%20in%20thick%20(approx.%2088%20sq%20ft%20bag)
  - Supplies: Envelope layer "Mineral-wool cavity insulation, 3.5 in (2x4 cavity)" — 233.7 sq ft × 1.08 waste/laps ÷ 88.1 sq ft per unit = 3 unit(s). Confirm product coverage, seams/tape and substrate compatibility. (Building envelope) ×3
  - Used by modules: Building envelope
  - Notes: Sample catalog estimate (not live stock). R-15 cavity insulation planning value for 2x4 wall; confirm manufacturer coverage, friction fit, fire/exposure limits and local code.
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **Mineral-wool batt insulation, R-23, 5.5 in thick (approx. 88 sq ft bag)** — buy **3 × bag** (pack qty 1; 3 bags), needed 3 bags; unit price $82.00 (estimate), extended **$246.00**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=Mineral-wool%20batt%20insulation%2C%20R-23%2C%205.5%20in%20thick%20(approx.%2088%20sq%20ft%20bag)
  - Supplies: Envelope layer "Mineral-wool cavity insulation, 5.5 in (2x6 rafter cavity)" — 82.5 sq ft × 1.10 waste/laps ÷ 88.1 sq ft per unit = 2 unit(s). Confirm product coverage, seams/tape and substrate compatibility. (Building envelope) ×2; Envelope layer "Mineral-wool floor insulation, 5.5 in (2x6 joist cavity)" — 64.0 sq ft × 1.10 waste/laps ÷ 88.1 sq ft per unit = 1 unit(s). Confirm product coverage, seams/tape and substrate compatibility. (Building envelope) ×1
  - Used by modules: Building envelope
  - Notes: Sample catalog estimate (not live stock). R-23 cavity insulation planning value for 2x6 roof/floor; confirm product data and vented/unvented assembly listing.
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **Roofing underlayment / felt, 1 roll (approx. 400 sq ft cover)** — buy **1 × roll** (pack qty 1; 1 roll), needed 1 roll; unit price $34.98 (estimate), extended **$34.98**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=Roofing%20underlayment%20%2F%20felt%2C%201%20roll%20(approx.%20400%20sq%20ft%20cover)
  - Supplies: Roofing underlayment for Storage Shed (Storage Shed) ×1
  - Used by modules: Storage Shed
  - Notes: Sample catalog estimate (not live stock)
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **Weather-resistive barrier / housewrap roll, 3 ft x 100 ft (300 sq ft nominal)** — buy **1 × roll** (pack qty 1; 1 roll), needed 1 roll; unit price $39.98 (estimate), extended **$39.98**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=Weather-resistive%20barrier%20%2F%20housewrap%20roll%2C%203%20ft%20x%20100%20ft%20(300%20sq%20ft%20nominal)
  - Supplies: Envelope layer "Weather-resistive barrier / drainage plane" — 233.7 sq ft × 1.15 waste/laps ÷ 300 sq ft per unit = 1 unit(s). Confirm product coverage, seams/tape and substrate compatibility. (Building envelope) ×1
  - Used by modules: Building envelope
  - Notes: Sample catalog estimate (not live stock). 300 sq ft nominal; laps, cap treatment and tape reduce net coverage (waste factor applied). Not roof underlayment and not window head flashing.
  - Checklist: [ ] owned [ ] packed (persisted in project progress)

### Doors & Windows

- [ ] **36 x 80 in exterior shed door (slab or prehung — confirm handing and jamb)** — buy **1 × each** (pack qty 1; 1 each), needed 1 each; unit price $229.00 (estimate), extended **$229.00**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=36%20x%2080%20in%20exterior%20shed%20door%20(slab%20or%20prehung%20%E2%80%94%20confirm%20handing%20and%20jamb)
  - Supplies: 36 x 80 in exterior shed door for Storage Shed (Storage Shed) ×1
  - Used by modules: Storage Shed
  - Notes: Sample catalog estimate (not live stock). Confirm rough opening, handing, threshold/flashing and local wind-rated door requirements. Door is purchased, not cut from sheet goods.
  - Checklist: [ ] owned [ ] packed (persisted in project progress)

### Hardware

- [ ] **10d common nails, 1 lb (sample estimate, approx. 65 nails)** — buy **1 × 1 lb box** (pack qty 1; 1 box), needed 1 box; unit price $8.98 (estimate), extended **$8.98**.
  - Supplier: Lowe's - sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Supplies: 10d common nails, 1 lb (≈65 nails planning, PROVISIONAL): 56 planned nails for 14 rafters × 2 ends = 28 rafter ends at plates/ridge (2 per end). This is a synthetic two-per-end allowance, NOT a manufacturer or code nailing schedule. Uplift connectors (e.g., listed ties/hangers) and local high-wind requirements are UNRESOLVED. (Storage Shed) ×1
  - Used by modules: Storage Shed
  - Notes: Sample planning estimate for sheathing/deck blocking where a connector schedule does not govern. Confirm sheathing manufacturer nailing, edge/field spacing and code requirements.
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **16d common framing nails, 1 lb (sample estimate, approx. 50 nails)** — buy **3 × 1 lb box** (pack qty 1; 3 boxs), needed 3 boxs; unit price $8.98 (estimate), extended **$26.94**.
  - Supplier: Lowe's - sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Supplies: 16d common framing nails, 1 lb (≈50 nails planning): 140 planned nails for wall framing (60 stud/king/jack ends + 72 plate laps/corners/perimeter + 8 header). Planning allowance — confirm local nailing and engineer/connector requirements before framing. (Storage Shed) ×3
  - Used by modules: Storage Shed
  - Notes: Sample planning estimate for hand-driven framing takeoff. Counts are planning allowances tied to modeled connections/steps, not a sealed connector schedule. Confirm local framing nailing, connector manufacturer schedules and nail type/coating.
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **8d ring-shank sheathing nails, 1 lb (sample estimate, approx. 90 nails)** — buy **12 × 1 lb box** (pack qty 1; 12 boxs), needed 12 boxs; unit price $9.48 (estimate), extended **$113.76**.
  - Supplier: Lowe's - sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Supplies: Sheathing nails (8d ring-shank, 1 lb ≈ 90): 1068 planned fasteners for wall/gable/roof panels (wall 728, gables 76, roof 264; perimeter @6 in, field @12 in o.c. planning allowances). Confirm panel manufacturer schedule and local code; screws/ring-shank and coating must suit exposure. (Storage Shed) ×12
  - Used by modules: Storage Shed
  - Notes: Sample planning allowance computed from modeled wall/roof sheathing perimeter at 6 in o.c. and field at 12 in o.c. Confirm the actual panel manufacturer schedule and local code; screws may be required for some assemblies. Galvanized coating appropriate to exposure.
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **Exterior utility hinge pair** — buy **1 × pair** (pack qty 1; 1 pair), needed 1 pair; unit price $8.50 (estimate), extended **$8.50**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=Exterior%20utility%20hinge%20pair
  - Supplies: Exterior door hinges for Storage Shed (Storage Shed) ×1
  - Used by modules: Storage Shed
  - Notes: Sample catalog estimate (not live stock)
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **Structural / ledger screws, 50 ct (length per connection)** — buy **1 × box** (pack qty 1; 1 box), needed 1 box; unit price $18.50 (estimate), extended **$18.50**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=Structural%20%2F%20ledger%20screws%2C%2050%20ct%20(length%20per%20connection)
  - Supplies: Structural / ledger screws, 50 ct (planning): 42 screws = 21 floor-joist × skid crossings × 2 screws. Confirm screw length (joist 2x6 over skid) and that structural screws plus toenail/skid detail are accepted for the modeled floor; joist-to-skid connections are not a LUS26Z face-hanger application. (Storage Shed) ×1
  - Used by modules: Storage Shed
  - Notes: Sample catalog estimate (not live stock)
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **Utility handle, 4 in** — buy **1 × each** (pack qty 1; 1 each), needed 1 each; unit price $6.50 (estimate), extended **$6.50**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=Utility%20handle%2C%204%20in
  - Supplies: Door pull for Storage Shed (Storage Shed) ×1
  - Used by modules: Storage Shed
  - Notes: Sample catalog estimate (not live stock)
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **Zinc hasp latch** — buy **1 × each** (pack qty 1; 1 each), needed 1 each; unit price $9.50 (estimate), extended **$9.50**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=Zinc%20hasp%20latch
  - Supplies: Door hasp/latch for Storage Shed (Storage Shed) ×1
  - Used by modules: Storage Shed
  - Notes: Sample catalog estimate (not live stock)
  - Checklist: [ ] owned [ ] packed (persisted in project progress)

### Lumber & Building Materials

- [ ] **1x2 x 8 ft lumber** — buy **3 × board** (pack qty 1; 3 boards), needed 3 boards; unit price $6.00 (estimate), extended **$18.00**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=1x2x8%20lumber
  - Supplies: Storage Shed door side trim / jamb boards (1x2) ×2; Storage Shed door head trim (1x2) ×1
  - Used by modules: Storage Shed
  - Notes: Sample catalog estimate (not live stock)
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **2x4 x 8 ft ground-contact pressure-treated** — buy **4 × board** (pack qty 1; 4 boards), needed 4 boards; unit price $5.95 (estimate), extended **$23.80**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=2x4x8%20pressure%20treated%20lumber
  - Supplies: Storage Shed treated bottom plate — back ×1; Storage Shed treated bottom plate — sides ×2; Storage Shed treated bottom plate — front left of door ×1; Storage Shed treated bottom plate — front right of door ×1
  - Used by modules: Storage Shed
  - Notes: Sample catalog estimate (not live stock)
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **2x4 x 8 ft lumber** — buy **27 × board** (pack qty 1; 27 boards), needed 27 boards; unit price $4.25 (estimate), extended **$114.75**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=2x4x8%20lumber
  - Supplies: Storage Shed full-height wall studs & kings (2x4) ×21; Storage Shed double top plate — sides ×4; Storage Shed door jack studs (2x4) ×2
  - Used by modules: Storage Shed
  - Notes: Sample catalog estimate (not live stock)
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **2x6 x 10 ft lumber** — buy **7 × board** (pack qty 1; 7 boards), needed 7 boards; unit price $10.65 (estimate), extended **$74.55**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=2x6x10%20lumber
  - Supplies: Storage Shed floor joists (2x6) ×7
  - Used by modules: Storage Shed
  - Notes: Sample catalog estimate (not live stock)
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **2x6 x 8 ft lumber** — buy **14 × board** (pack qty 1; 14 boards), needed 14 boards; unit price $7.50 (estimate), extended **$105.00**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=2x6x8%20lumber
  - Supplies: Storage Shed roof rafters (2x6) ×13; Storage Shed door header — double 2x6 ×2
  - Used by modules: Storage Shed
  - Notes: Sample catalog estimate (not live stock)
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **4x4 x 10 ft ground-contact pressure-treated** — buy **3 × board** (pack qty 1; 3 boards), needed 3 boards; unit price $25.49 (estimate), extended **$76.47**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=4x4x10%20pressure%20treated%20lumber
  - Supplies: Storage Shed 4x4 floor skids ×3
  - Used by modules: Storage Shed
  - Notes: Sample catalog estimate (not live stock)
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **7/16 in x 4 ft x 8 ft OSB sheathing** — buy **11 × sheet** (pack qty 1; 11 sheets), needed 11 sheets; unit price $19.50 (estimate), extended **$214.50**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=7%2F16%204x8%20OSB%20sheathing
  - Supplies: Storage Shed front wall sheathing 47.875 x 95.875 ×1; Storage Shed back wall sheathing 47.875 x 95.875 ×2; Storage Shed left wall sheathing 47.875 x 95.875 ×2; Storage Shed right wall sheathing 47.875 x 95.875 ×2; Storage Shed roof sheathing panel 61.847 (slope) x 47.875 (along ridge) ×4; Storage Shed gable sheathing blank 47.875 x 11.891 (trim to triangle) ×4
  - Used by modules: Storage Shed
  - Notes: Sample estimate. Nominal 4x8; actual panel size modeled as 47-7/8 x 95-7/8 per LP OSB Sheathing published panel size (sized 1/8 in under nominal for spacing). Confirm the exact product you buy.
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **Interior 1/2 in plywood wall/ceiling finish panel, 32 sq ft (4 x 8 ft nominal)** — buy **12 × sheet** (pack qty 1; 12 sheets), needed 12 sheets; unit price $36.00 (estimate), extended **$432.00**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=Interior%201%2F2%20in%20plywood%20wall%2Fceiling%20finish%20panel%2C%2032%20sq%20ft%20(4%20x%208%20ft%20nominal)
  - Supplies: Envelope layer "Interior 1/2 in plywood wall finish" — 233.7 sq ft × 1.10 waste/laps ÷ 32 sq ft per unit = 9 unit(s). Confirm product coverage, seams/tape and substrate compatibility. (Building envelope) ×9; Envelope layer "Interior 1/2 in plywood ceiling finish" — 82.5 sq ft × 1.12 waste/laps ÷ 32 sq ft per unit = 3 unit(s). Confirm product coverage, seams/tape and substrate compatibility. (Building envelope) ×3
  - Used by modules: Building envelope
  - Notes: Sample catalog estimate (not live stock). Finish panel planning allowance; adds dead load and may affect fire rating. Not pre-cut by this envelope line item.
  - Checklist: [ ] owned [ ] packed (persisted in project progress)

### Paint

- [ ] **Exterior paintable sealant, 10 oz tube** — buy **2 × tube** (pack qty 1; 2 tubes), needed 2 tubes; unit price $8.98 (estimate), extended **$17.96**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=Exterior%20paintable%20sealant%2C%2010%20oz%20tube
  - Supplies: Exterior sealant for Storage Shed (Storage Shed) ×2
  - Used by modules: Storage Shed
  - Notes: Sample catalog estimate (not live stock)
  - Checklist: [ ] owned [ ] packed (persisted in project progress)

### Roofing

- [ ] **Roofing nails, 1 lb (sample estimate, approx. 150 nails)** — buy **3 × 1 lb box** (pack qty 1; 3 boxs), needed 3 boxs; unit price $8.48 (estimate), extended **$25.44**.
  - Supplier: Lowe's - sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Supplies: Roofing nails (1 lb ≈ 150): 357 planned nails = 3 bundle(s) × ~27 shingles/bundle × 4 nails + 10% starter/ridge allowance. Confirm shingle manufacturer nail length, placement and high-wind count; roofing nails are not a substitute for the sheathing fasteners below. (Storage Shed) ×3
  - Used by modules: Storage Shed
  - Notes: Sample planning allowance based on 4 nails per shingle and bundle coverage. Confirm shingle manufacturer nail length, placement, count and high-wind requirements; starter/ridge coverage is an allowance, not a sealed roof schedule.
  - Checklist: [ ] owned [ ] packed (persisted in project progress)

### Tools already owned (not purchased)

`tape-measure`, `circular-saw`, `drill-driver`, `square`

### Tools to borrow / rent / acquire (or outsource the related work)

- **level** — Set out and build framed floor; Frame shed walls; Install wall sheathing (+4 more) (7 step/cut references)
- **sawhorses** — Set out and build framed floor; Frame shed walls; Build gable roof framing, sheathing and covering (3 step/cut references)
- **ladder** — Frame shed walls; Install wall sheathing; Build gable roof framing, sheathing and covering (+1 more) (4 step/cut references)
- **jigsaw** — Install wall sheathing; Sheathe gable ends; Install shed door, trim and flashing (+2 more) (5 step/cut references)
- **clamps** — Install wall sheathing (1 step/cut reference)
- **caulk-gun** — Build gable roof framing, sheathing and covering; Install shed door, trim and flashing; Final envelope, ventilation and inspection review (3 step/cut references)

### Cost summary

- Exact purchase subtotal (priced lines): **$2,896.09**
- Contingency (10% of subtotal): $289.61
- Estimated sales tax (0% placeholder): $0.00
- **Estimated store checkout (cash): $3,185.70**
- Budget: $1,800.00; remaining: **-$1,385.70**
- Value of shop stock consumed at replacement cost: $234.96 (not cash outlay)
- Buying everything new instead would cost about $3,439.21; **cash saved by using inventory: $253.51**
- Inventory coverage: sheet yield 93.4%, linear yield 84.1%; sheet regions 14, linear regions 68.

### Pre-departure summary

- Unresolved prices: 0 line(s). Estimated (not live verified) prices: 27 line(s).
- Stock freshness: live availability not queried; 27 line(s) need store confirmation. Product identity without a price is labeled separately (see catalog entries verified 2026-12-27).
- Transport: 4 x 8 ft sheet goods require a full-size truck/trailer or delivery — plan tie-downs and weather protection. Longest lumber item is 10 ft (120 in) — confirm vehicle length/rack and flag any overhang. Heavy/bulky items: Architectural shingles, 1 bundle (approx. 33.3 sq ft cover) ×3; 36 x 80 in exterior shed door (slab or prehung — confirm handing and jamb) ×1; 7/16 in x 4 ft x 8 ft OSB sheathing ×11; Interior 1/2 in plywood wall/ceiling finish panel, 32 sq ft (4 x 8 ft nominal) ×12 — bring help or arrange delivery; check vehicle payload.
- Extra-trip risks: substitute out-of-stock sheet/board products only after rerunning the cut check; verify actual sheet dimensions and thickness before cutting; confirm door handing/rough opening if a shed door is purchased.

### Inventory used (deducted only when you explicitly apply usage)

- Exterior construction screws, 5 lb — used 1 box of 1 (0 left); value $39.98; supplies: Exterior coated construction screws, 5 lb box (≈350 screws planning): 72 planned deck-to-joist fasteners (2 deck piece(s); perimeter lines @6 in, interior joist lines @12 in o.c.). Confirm screw length so it does not protrude, coating compatible with treated lumber/connectors, and local code. ×1
- Interior wood glue, 16 oz — used 1 bottle of 1 (0 left); value $5.98; supplies: Exterior-rated wood glue / adhesive for Storage Shed wall plates and trim (confirm exterior rating) ×1
- Lumber 2x4 x 10 ft — used 2 boards of 2 (0 left); value $13.00; supplies: Storage Shed full-height wall studs & kings (2x4) (Storage Shed) ×1; Storage Shed cripple studs above door header (2x4) (Storage Shed) ×1; Storage Shed cripple studs above door header (2x4) (Storage Shed) ×1; Storage Shed cripple studs above door header (2x4) (Storage Shed) ×1; Storage Shed full-height wall studs & kings (2x4) (Storage Shed) ×1
- Lumber 2x4 x 8 ft — used 6 boards of 6 (0 left); value $25.50; supplies: Storage Shed double top plate — front/back (Storage Shed) ×1; Storage Shed double top plate — front/back (Storage Shed) ×1; Storage Shed double top plate — front/back (Storage Shed) ×1; Storage Shed double top plate — front/back (Storage Shed) ×1; Storage Shed full-height wall studs & kings (2x4) (Storage Shed) ×1; Storage Shed full-height wall studs & kings (2x4) (Storage Shed) ×1
- Lumber 2x6 x 8 ft — used 2 boards of 2 (0 left); value $15.00; supplies: Storage Shed ridge board (2x6) (Storage Shed) ×1; Storage Shed roof rafters (2x6) (Storage Shed) ×1
- 3/4 in plywood, 4 x 8 — used 2 sheets of 2 (0 left); value $116.00; supplies: Storage Shed floor deck panel 48 x 96 (Storage Shed) ×1; Storage Shed floor deck panel 48 x 96 (Storage Shed) ×1
- 7/16 in OSB sheathing, 4 x 8 — used 1 sheet of 1 (0 left); value $19.50; supplies: Storage Shed front wall sheathing 47.875 x 95.875 (Storage Shed) ×1

## Illustrated build sequence (instructional draft — verify against approved plans and manufacturer instructions)

### 1. Set out and build framed floor 
Level 3 4x4 treated skids on compacted, drained gravel or solid blocking. Cut 7 2x6 joists to 96.000 in and fasten at 16 in on center, then lay the 0.75 in plywood deck with 1/8 in panel gaps and fasten to every joist. Deck panel pieces are listed in the cut list (check the Cut plan for sheet nesting).
- **Module:** Storage Shed
- **Parts:** `shed-skids`, `shed-joists`, `shed-deck-48.0000x96.0000`
- **Tools:** circular-saw, drill-driver, tape-measure, level, square, hammer, sawhorses
- **Hardware / consumables:** exterior-screws-5lb, structural-screws-50
- **Check measurement:** Floor footprint 96.000 x 96.000 in; perimeter joists level within 1/8 in; deck top at 9.750 in above grade datum.
- **Caution:** The grade datum (y = 0) is the top of the support surface under skids. Confirm local frost depth, drainage, and skid bearing before building.

### 2. Frame shed walls 
Snap chalk lines on the deck for the 95.125 x 95.125 in frame. Assemble four walls flat: treated bottom plates, double top plates, studs at 16 in o.c.; frame the 36 x 80 in door rough opening with king and jack studs and a double 2x6 header. Raise and brace walls plumb, square, and with matching diagonals. Fasten bottom plates to the floor/deck.
- **Module:** Storage Shed
- **Parts:** `shed-plate-bottom-back`, `shed-plate-bottom-sides`, `shed-plate-bottom-front-l`, `shed-plate-bottom-front-r`, `shed-plate-top-fb`, `shed-plate-top-sides`, `shed-studs-full`, `shed-studs-jacks`, `shed-studs-cripples`, `shed-door-header`
- **Tools:** circular-saw, drill-driver, hammer, square, level, tape-measure, chalk line, ladder, sawhorses
- **Hardware / consumables:** structural-screws-50, exterior-screws-5lb, wood-glue-16oz, framing-nails-16d-1lb
- **Depends on steps:** shed-floor
- **Check measurement:** Frame outside 95.125 x 95.125 in; walls plumb within 1/8 in; top plates level within 1/4 in across diagonals; rough opening width 38.00 in x height 80.00 in.
- **Temporary support:** Brace each wall with at least two diagonal braces before releasing it.
- **Caution:** Plates must be straight and not cupped. Use approved connectors/anchors at bottom plates; follow local high-wind and uplift requirements.

### 3. Install wall sheathing 
Fasten 0.4375 in OSB sheathing with the long edge vertical (if wall height ≤ 95.875 in) or full intact panels on 96 in walls. Keep 1/8 in gaps between panels and at openings; fasten perimeter edges at 6 in o.c. and field edges at 12 in o.c. per the panel manufacturer. Cut the door rough opening only after panels are fastened and checked for square. Actual panel size is 47.875 x 95.875 in (undersized for spacing) — do not assume nominal 48 x 96 coverage.
- **Module:** Storage Shed
- **Parts:** `shed-sheath-front-0`, `shed-sheath-back-1`, `shed-sheath-left-2`, `shed-sheath-right-3`
- **Tools:** circular-saw, drill-driver, tape-measure, square, level, jigsaw, ladder, clamps
- **Hardware / consumables:** exterior-screws-5lb, structural-screws-50, sheathing-nails-8d-1lb
- **Depends on steps:** shed-walls
- **Check measurement:** Sheathing seams fall on framing (studs/plates/blocking), 1/8 in panel gaps, no unsupported panel edges, door opening aligned with rough framing.
- **Review / hold point:** do not cover or load until checked (qualified reviewer where required).
- **Caution:** OSB sheathing is not a finished exterior wall alone. Weather-resistive barrier, flashing, siding/trim, and corner closures are required for a complete weather-tight assembly and are allowances to finish.

### 4. Sheathe gable ends 
Cut two 95.125 in wide x 11.891 in tall gable triangles from the listed OSB blanks, or measure each gable in place and transfer the angle. Fasten to the end studs and top plate with 1/8 in edge setbacks.
- **Module:** Storage Shed
- **Parts:** `shed-gable-blank-0`
- **Tools:** circular-saw, jigsaw, drill-driver, tape-measure, square, level
- **Hardware / consumables:** exterior-screws-5lb, sheathing-nails-8d-1lb
- **Depends on steps:** shed-walls
- **Check measurement:** Gable peak centered at ridge (x = 0), ridge height 117.641 in above floor top; both gables match.

### 5. Build gable roof framing, sheathing and covering 
Cut 14 rafters at 61.847 in along the top edge (or measure in place) and notch/seat them on the doubled top plates. Install the 2x6 ridge board on temporary props, then rafters at 16 in o.c. with a ridge/rafter connector at each rafter. Sheathe each slope with 2 full-width OSB strips running from ridge to eave, crosscut to slope length 61.847 in, keeping 1/8 in gaps. Cover with underlayment, drip edge, and architectural shingles in accordance with the shingle manufacturer's installation instructions for a 3.0:12 slope.
- **Module:** Storage Shed
- **Parts:** `shed-roof-panels`, `shed-rafters`, `shed-ridge`
- **Tools:** circular-saw, drill-driver, hammer, tape-measure, square, level, ladder, chalk line, sawhorses, caulk-gun
- **Hardware / consumables:** structural-screws-50, exterior-screws-5lb, architectural-shingles-bundle, roofing-underlayment-roll, drip-edge-10ft, exterior-caulk-tube, framing-nails-10d-1lb, sheathing-nails-8d-1lb, roofing-nails-1lb
- **Depends on steps:** shed-sheathing, shed-gables
- **Check measurement:** Ridge centered over footprint; slope length 61.847 in; sheathing extends 12.0 in past wall line at eave; rake overhang 0.00 in each gable; roof area approx. 82.5 sq ft.
- **Temporary support:** Support the ridge board with props before placing rafters.
- **Review / hold point:** do not cover or load until checked (qualified reviewer where required).
- **Caution:** Roofing is not weather-tight until underlayment, drip edge, flashing, and shingles are installed per manufacturer. Ridge vent/ventilation, ice barrier (where required), and eave/rake details must be confirmed for the site.

### 6. Install shed door, trim and flashing 
Check the rough opening is plumb, square, and 38.00 x 80.00 in. Set the purchased 36 x 80 in door (catalog item is 36 x 80) with the specified handing; shim hinges, leaving even reveals, and fasten the jamb through shims into framing. Flash the head and jambs, fit the 1x2 trim (actual 0.75 x 1.5 in) around the opening without intruding on the clear width, and install the pull, hasp and exterior latch. Confirm the door swings 95 deg outward without binding.
- **Module:** Storage Shed
- **Parts:** `shed-door-jambs`, `shed-door-head-trim`
- **Tools:** drill-driver, level, square, tape-measure, caulk-gun, jigsaw
- **Hardware / consumables:** exterior-door-36x80, utility-hinge-pair, hasp-latch, utility-pull, flashing-roll-4in, exterior-caulk-tube
- **Depends on steps:** shed-sheathing
- **Check measurement:** Door clear opening at least 32 in wide x 80 in high; reveals even; door self-closes/latches; outward swing clear of stored objects.
- **Caution:** Catalog door is a 36 x 80 sample item. If you change the door size, select a matching product and confirm the rough opening and header. Local wind/uplift requirements for door anchorage remain unresolved.

### 7. Final envelope, ventilation and inspection review 
Walk the full envelope: flash and seal all penetrations, verify roof covering and drip edge, install gable/eave ventilation and any exterior finish/siding per the selected system. Confirm wall bracing/connectors, anchor bolts at plates, and door operation. Call for required inspections before covering work where applicable. Keep a copy of this report for the reviewer.
- **Module:** Storage Shed
- **Tools:** tape-measure, level, ladder, caulk-gun
- **Depends on steps:** shed-roof, shed-door
- **Check measurement:** Punch list complete; no unresolved structural or jurisdictional items are marked ready.
- **Review / hold point:** do not cover or load until checked (qualified reviewer where required).

### 8. Install water management, air control and insulation layers 
Install layers in the stated order from the drainage plane outward/inward. Integrate WRB, head/sill flashings, rainscreen gap, insulation (full cavity coverage; no compression), air barrier and interior finish. Inspect laps/flashing/air sealing BEFORE concealment. Do not install a vapor retarder on both sides unless a hygrothermal review approves it. Confirm product instructions and local code.
- **Module:** Building envelope
- **Tools:** tape-measure, utility-knife, caulk-gun, drill-driver, hammer, square, level, stapler
- **Hardware / consumables:** exterior-siding-panel-32sf, wrb-housewrap-3x100, mineral-wool-r15-batt, air-barrier-membrane-400sf, interior-plywood-panel-32sf, mineral-wool-r23-batt
- **Check measurement:** Stage inspection before covering: WRB laps shed downhill; head flashing over WRB; weeps/base of rainscreen open; cavities fully filled at corners/edges; air barrier continuous at corners, plates, openings and penetrations; roof ventilation path open; required accessories present.
- **Review / hold point:** do not cover or load until checked (qualified reviewer where required).
- **Caution:** Water-route and thermal results are screening calculations only. Hidden defects remain in the issue list until repaired. No condensation immunity, watertightness, energy-code compliance or sealed engineering is claimed.

## Physical journal / as-built record (independent of design undo)

- Physical journal entries: 0 (0 effective, 0 corrected).
- Cut units recorded: 0 cut, 0 short/damaged, 0 installed, 91 pending of 91.
- Salvaged offcuts available: 0.
- Journal entries remain effective regardless of design undo/redo; corrections are compensating entries and imports are idempotent by source id.

## Regulatory and source notes

These sources were consulted for context and are not a legal opinion, permit determination, or quotation from the adopted code:

- **Tennessee State Fire Marshal's Office Currently Adopted Codes** — Tennessee Department of Commerce & Insurance. Retrieved 2026-12-27. <https://tn.gov/commerce/fire/codes-enforcement/history.html>  
  Used for: Statewide code adoption context: IRC 2018 edition with amendments (effective 7/16/2020) and IBC 2021 (effective 4/17/2025) among other codes.  
  Limits: Adoption summary only. Local governments that enforce their own codes or opt out may differ. No code text or local amendment is quoted or interpreted here.
- **Residential Permits** — Tennessee Department of Commerce & Insurance, State Fire Marshal's Office. Retrieved 2026-12-27. <https://tn.gov/commerce/fire/residential-permits.html>  
  Used for: States that the 2018 IRC and 2018 IECC are adopted and that a state residential building permit is not required for detached garages, sheds, barns or other detached structures not used for living purposes; also explains local enforcement / opt-out.  
  Limits: This state-permit statement is not a local zoning or permit determination and does not address local codes, setbacks, HOAs or inspection requirements.
- **IRC Section R105.2 permit-exemption baseline (one-story detached accessory structures ≤ 200 sq ft)** — International Code Council model code, referenced by local adoption pages (e.g. Madison County, TN). Retrieved 2026-12-27. <https://madisoncountytn.gov/573/Permit-Exemptions>  
  Used for: Labeled scenario search bound of 64–200 sq ft footprint, based on the common model-code exemption size for one-story detached accessory structures.  
  Limits: Not a determination for the user's jurisdiction. Local thresholds, amendments, setbacks, height limits and use restrictions vary and must be confirmed with the local building and zoning offices.
- **LP OSB Sheathing — product panel size 47-7/8 x 95-7/8 in** — LP Building Solutions. Retrieved 2026-12-27 (via search result snippet). <http://lpcorp.com/products/panels/lp-osb-sheathing>  
  Used for: Modeling actual undersized OSB sheathing panels (1/8 in under nominal 4 x 8) in wall/roof/gable coverage and sheet layouts.  
  Limits: Generic product-family data. The specific panel you buy may differ; confirm actual size and span rating on the product label.
- **Top Choice #2 Prime Pressure Treated Lumber 2 x 4 x 8 ft — Lowe's item 50200683** — Lowe's. Retrieved 2026-12-27 (search/index result; price and availability not captured). <https://www.lowes.com/pd/Top-Choice-2-Prime-Pressure-Treated-Lumber-Common-2-x-4-x-8-Actual-1-5-in-x-3-5-in-x-96-in/50200683>  
  Used for: Verified product identity and actual surfaced dimensions (1.5 x 3.5 x 96 in) for an alternative treated 2x4 catalog entry. Price and stock remain unknown.  
  Limits: Price and store stock were not retrieved. No live availability is claimed.
- **2 in x 4 in x 8 ft lumber (actual 1.5 x 3.5 x 8 ft) — Lowe's item 1000028713** — Lowe's. Retrieved 2026-12-27 (search/index result; price and availability not captured). <https://www.lowes.com/pd/Common-2-in-x-4-in-x-8-ft-Actual-1-5-in-x-3-5-in-x-8-ft-Lumber/1000028713>  
  Used for: Verified product identity and actual dimensions for an alternative 2x4 catalog entry. Price and stock remain unknown.  
  Limits: Price and store stock were not retrieved. No live availability is claimed.

Search bounds are a scenario assumption for this test, not a statement of Tennessee or local law. The local building and zoning authority must confirm permit requirements, setbacks, height limits, inspections and applicable code editions.

## What a local official or qualified engineer still needs to confirm

1. City/town and county having jurisdiction, applicable code edition/amendments, permit exemption and inspection requirements.
2. Zoning setbacks, height/area limits, HOA covenants and intended use (occupied vs. storage; utility/generator operation is not covered).
3. Site-specific wind, snow, seismic, exposure, soil bearing, drainage and frost depth; continuous load path, connectors, uplift/bracing and anchorage.
4. Exterior weather barrier, flashing, siding/trim, roof covering/ventilation/ice barrier details, and final door/window product performance.
5. Product substitutions with actual dimensions, thickness, span rating and load rating; capacity, fit, cost and cut allocation must be rerun after any change.
6. For structures beyond prescriptive scope, sealed structural engineering and local plan review. This application does not stamp, certify or approve any design.

## Limitations and unchecked items

- Planning checks use conservative idealized beam deflection/bending, four-caster load sharing, slide class and wall-fastener capacity approximations. They do not replace connection design, lateral analysis, wind uplift, seismic, fatigue or fire review.
- The shed solver supports gable roofs only in this build; single-slope roofs, decks, ICF structures and houses are not implemented (roadmap items).
- Wall sheathing/siding corner and trim coverage tolerances (0.875 in scenario allowance) must be verified for final cladding/trim; OSB actual size is modeled as 47-7/8 × 95-7/8 in for spacing.
- Live retailer pricing and store stock are not available through this application; sample prices are estimates and verified product identities carry no captured price unless you enter one.
- Always follow tool manuals, material manufacturer instructions, local codes and safe work practices. Review hold points with a qualified person before covering or loading.

_End of report — rev 2 — BuildWorks_
