# BuildWorks report — Novel rolling workbench - 6 measured totes

**Revision 1 · Custom / Blank · generated 12/27/2026, 9:41:22 PM · DRAFT — NOT FOR CONSTRUCTION**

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
| Geometric fit | **WARN** | Fit OK with warnings | Door and drawer collide at an intermediate simultaneous pose Sloped-floor leveling requirement computed - verify measured slope and product range |
| Stock allocation | **PASS** | All parts allocated | 3 sheet(s) / 2 board(s) allocated; sheet yield 56.0%, linear yield 68.2%. 4 inventory line(s) used, saving about $231.53 vs. buying all new. Every part is placed on a stock or purchased sheet/board with kerf accounted for. |
| Shopping completeness | **WARN** | Draft pricing / missing details | 5 purchase line(s); exact subtotal $129.92, checkout with 10% contingency and 0% tax ≈ $142.91. All lines have prices. 5 line(s) use sample estimates rather than verified live prices; 5 line(s) lack a product number. Quantities are computed from model parts, coverage rules, package rounding and inventory; tool needs are listed separately. |
| Local availability | **UNRESOLVED** | Needs store confirmation | Live stock was not queried from Lowe's or any retailer (no public store-inventory API is used). Every purchase line starts as availability "unknown"; confirm stock at your selected store or update the catalog after checking. 5 line(s) require a pre-trip stock confirmation. |
| Structural checks | **PASS** | Implemented checks pass | 0 implemented structural/safety checks pass. No structural warnings. Scope: bending deflection/stress of work surfaces, shelves, rafters and floor joists; caster, drawer-slide and wall-mount capacities; bearing pressure; tip-over restraint. Planning values only — not a sealed engineering review. |
| Jurisdictional review | **NA** | Not modeled for this project type | Jurisdictional/code review is not modeled for non-building projects. Check local requirements for your use (for example deck/balcony loads, rental/HOA rules, or equipment ventilation). |
| Tools & outsourced cuts | **PASS** | Tool list covered | Owned: Circular saw, Drill/driver, Tape measure & pencil, Framing square / speed square, Sawhorses (2). All tools referenced by the build steps are marked owned. Field sheet cuts: 18 part(s) including 0 rip(s), 18 pure crosscut(s), 0 diagonal(s); field linear crosscuts: 4. Outsourced cuts needed with current tools: 0. |

## Inputs, constraints and unresolved information

- **Space:** 26 ft 8 in × 26 ft 8 in × 10 ft high (320 × 320 × 120 in).
- **Ergonomics:** user height 70 in; task general; work-zone depth 30 in; dominant hand right.
- **Intended loads:** work surface 100 lb; shelf 40 lb; drawer 30 lb; stored contents 100 lb; equipment 35 lb; wall hanging 50 lb; roof live 20 psf; floor live 40 psf; support bearing 150 psf.
- **Tools marked owned:** circular-saw, drill-driver, tape-measure, square, sawhorses.
- **Site:** (city/town unresolved), (county unresolved), Tennessee; jurisdiction resolved = false.

### Explicit constraints (preserved until edited)

- **HARD** · Finished working height fixed = `38.5` in (source: user) — Measured from garage floor to finished work surface; leveling and rolling states must both respect this target.
- **HARD** · Measured floor slope (synthetic labeled measurement) = `1.25` % (source: user) — Synthetic qualification measurement - confirm with level/laser on site.
- **HARD** · Adjustable leveling feet total range (planning reference) = `1.5` in (source: assumed) — Planning reference for leveling-foot-set4; verify actual product range.
- **HARD** · Two driver body profiles (equal reach, different body size) = `[{"name":"compact 12V driver","reachIn":2.5,"bodyLengthIn":3,"bodyHeightIn":3.5,"bodyWidthIn":3},{"name":"large 18V hammer driver","reachIn":2.5,"bodyLengthIn":7.5,"bodyHeightIn":5.5,"bodyWidthIn":4}]` (source: user) — Synthetic qualification profiles; reach equal, body sizes differ. Confirm actual tools.
- **HARD** · Car stays parked during work and storage = `true` (source: user)

### Assumptions


### Unknowns / unresolved decisions

- **[OPEN]** **Engineering/measurement assumption 1** — Tote 1..6 dimensions are labeled synthetic measurements: tote 3 (20 x 14 x 11.25) conflicts with the original uniform 16 in bay idea and tote 2 height 10.5 conflicts with the assumed 12 in clear opening; remedy: two measured shelves at 15 in clear each, widest bay 20 in + gaps, all six distinct totes modeled individually. Resolution needed: Verify by measurement and current manufacturer/local code before fabrication/use.
- **[OPEN]** **Engineering/measurement assumption 2** — Working height fixed at 38.5 in; rolling state uses 4 in locking casters (5.0 in mounting height) for repositioning only; leveling feet carry static work state on the 1.25% synthetic slope. Resolution needed: Verify by measurement and current manufacturer/local code before fabrication/use.
- **[OPEN]** **Engineering/measurement assumption 3** — Car is parked in the same garage; bench sits at the back with wing extending left; verify actual aisle and door swing on site. Resolution needed: Verify by measurement and current manufacturer/local code before fabrication/use.
- **[OPEN]** **Engineering/measurement assumption 4** — Concealed hinge 71B7550, TANDEM 563H, side-mount runner and leveling feet values are planning references only - current manufacturer instructions, drilling patterns, load/cycle limits and local code are NOT verified in this build. Resolution needed: Verify by measurement and current manufacturer/local code before fabrication/use.
- **[OPEN]** **Engineering/measurement assumption 5** — Circular saw insert mounting, blade slot, riving knife, guard and folding-wing support/bracket load are NOT modeled or approved. Resolution needed: Verify by measurement and current manufacturer/local code before fabrication/use.

## Geometry, space and weights

- Top-level modules/nodes: 1; evaluated solids: 32; moving/access envelopes: 11; estimated modeled weight: 128 lb; usable footprint (shed or modules): 20.92 sq ft.
- Evaluated overall extents: x 87.50–208.00, y 0.00–38.50, z 247.25–272.25 in.
- **Novel rolling workbench - 6 measured totes** (composed.assembly): footprint 10 ft 1/2 in × 2 ft 1 in × 3 ft 2 1/2 in high; weight 128 lb.

### Existing objects designed around

- **Parked car (synthetic measured envelope)** (Vehicle) — 70 W × 180 D × 60 H in at x=280, z=150, elevation 0, rotation 0°; required clearance F0/B0/L0/R0/T0 in; note: Synthetic qualification envelope for parked car; leave aisle and confirm actual vehicle footprint.

## Validation findings

Counts: **0 errors**, **3 warnings**, 7 passing, 3 informational.

### Errors (0)

_None._

### Warnings (3)

- **WARN · clearance · `composed.motion-interference` — Door and drawer collide at an intermediate simultaneous pose**  
  Pull out drawer 1 (undermount) + Open hinged bay door at intermediate simultaneous pose t=0.25 for both motions: Drawer 1 front (3/4 plywood) contacts Open hinged bay door: Hinged bay door (3/4 plywood) at 4.00 in / 23.8° (overlap 2.72 in).. Provide sequencing/interlock guidance or reposition; do not assume both move together safely. Sample t=1 alone is not proof of clear intermediate motion.
- **WARN · code · `composed.hardware-planning-reference` — Hardware entries are planning references, not verified current manufacturer instructions**  
  Selected hardware (leveling-foot-set4, blum-clip-top-155-71b7550, blum-tandem-563h-18, side-mount-runner-18) carries planning-reference limits/notes only. Verify current manufacturer installation instructions, drilling/mounting positions, clearances, load/cycle ratings, door weights and local requirements before machining, ordering or claiming fit. No manufacturer approval is claimed.
- **WARN · geometry · `composed.slope-leveling` — Sloped-floor leveling requirement computed - verify measured slope and product range**  
  Slope 1.25% across 96.00 in requires 1.200 in side-to-side leveling adjustment (modeled range 1.500 in); rolling state is for repositioning only - lock casters and engage leveling feet before work. Measured/synthetic slope must be confirmed on site.

### Informational (3)

- **INFO · clearance · `composed.motion-uncertainty` — Motion checks are sampled approximations**  
  11 motion(s) checked from t=0 upward. sampled at 60 intervals (t resolution 0.0167 ≈ 0.33 in) + 6 bisection refinement steps; 3D SAT exact per pose Manufacturer hinge/runner kinematics, stops, deflection and operator hand access remain separate.
- **INFO · clearance · `composed.drill-access-uncertainty` — Drill approach check scope**  
  AABB screening of two tool profiles (reach, body length, body height/width) along the declared drill axis at the modeled installation order. Hand, wrist, battery orientation, trigger clearance, screw length/chuck and withdrawal path are approximated, not measured. Rotated non-node solids are skipped and flagged as uncertainty.
- **INFO · geometry · `composed.scope` — Composed assembly scope**  
  Composed assemblies flow through typed primitives to stock allocation, parts, solids, motions, steps, BOM, exports and the fabrication auditor. Supports, loads, hardware-specific drilling and code compliance remain subject to separate engineering checks; placeholder primitives block readiness.

### Passing checks (7)

- **PASS · clearance · `composed.sequenced-access-ok` — Door-first sequence permits drawer travel**  
  Pull out drawer 1 (undermount) is blocked while Open hinged bay door is closed (intermediate collision), but the door-first sequence opens Open hinged bay door then pulls the drawer clear in sampled poses. Door-first sequence is clear in sampled poses; confirm hand access and that the user actually opens the door first (no automatic interlock is invented).
- **PASS · clearance · `composed.sequenced-access-ok` — Door-first sequence permits drawer travel**  
  Pull out drawer 2 (side-mount) is blocked while Open hinged bay door is closed (intermediate collision), but the door-first sequence opens Open hinged bay door then pulls the drawer clear in sampled poses. Door-first sequence is clear in sampled poses; confirm hand access and that the user actually opens the door first (no automatic interlock is invented).
- **PASS · clearance · `composed.motion-clear` — Modeled motion travel is clear**  
  Lift out saw insert: clear through modeled travel 12.00 in; Swing folding wing (approximate vertical hinge): clear through modeled travel 90.0 deg; Pull out drawer 1 (undermount): clear only after opening Open hinged bay door first; Pull out drawer 2 (side-mount): clear only after opening Open hinged bay door first; Open hinged bay door: clear through modeled travel 95.0 deg; Extract Tote 1 measured (27 gal class, synthetic): clear through modeled travel 20.00 in; Extract Tote 2 measured (mismatched, synthetic): clear through modeled travel 20.00 in; Extract Tote 3 measured (largest, synthetic): clear through modeled travel 20.00 in; Extract Tote 4 measured (small, synthetic): clear through modeled travel 20.00 in; Extract Tote 5 measured (mismatched, synthetic): clear through modeled travel 20.00 in; Extract Tote 6 measured (mismatched, synthetic): clear through modeled travel 20.00 in
- **PASS · clearance · `composed.drill-access-clear` — Drill approach is clear for both modeled tools at the installation step**  
  Blum CLIP top 155 deg concealed hinges 71B7550 (planning ref): clear for compact 12V driver & large 18V hammer driver; Blum TANDEM 563H 18 in undermount runner pair (planning ref): clear for compact 12V driver & large 18V hammer driver; 18 in side-mount ball-bearing runner pair (planning ref): clear for compact 12V driver & large 18V hammer driver; Utility hinge pair for folding wing (planning): clear for compact 12V driver & large 18V hammer driver. Screened as an AABB tool-envelope sweep (bit near mount, body extending along the drill axis); real chuck, battery, hand, screw placement and withdrawal still require shop verification.
- **PASS · geometry · `composed.bin-fit` — Distinct measured totes fit without overlap**  
  6 bin reference(s) resolved with 6 distinct identities and 6 distinct size set(s); no pairwise overlap in the modeled positions. Verify lid lips, handles and actual measured dimensions before building bays.
- **PASS · geometry · `composed.height-ok` — Finished working height matches the fixed requirement**  
  Modeled top surface 38.500 in vs required 38.500 in (difference 0.000 in).
- **PASS · inventory · `inventory.budget` — Estimated checkout within budget**  
  Estimated store checkout $142.91 vs. budget $400.00 (margin $257.09). Cash outlay is lower than buying everything new by about $231.53 thanks to shop inventory.

## Cutting exceptions and tool capability

- Full factory panels left intact: **0** panel part(s).
- Full factory panels needing only opening cutout(s): **0** part(s) (counted as sheet cuts).
- Sheet pieces requiring a crosscut only: 18; requiring a longitudinal rip: **0**; diagonal cuts: 0; notch cuts: 0; hole cuts: 0.
- Total sheet part units requiring any field sheet cut: **18**; linear board cut units: 4.

| Sheet part requiring field cuts | Qty | Operations | Rip? |
|---|---:|---|---|
| Lower tote shelf (3/4 plywood) (Novel rolling workbench - 6 measured totes) | 1 | crosscut | no |
| Upper tote shelf (3/4 plywood) (Novel rolling workbench - 6 measured totes) | 1 | crosscut | no |
| Drawer bay divider (3/4 plywood) (Novel rolling workbench - 6 measured totes) | 1 | crosscut | no |
| Top panel - tote bay (3/4 plywood) (Novel rolling workbench - 6 measured totes) | 1 | crosscut | no |
| Top strip - right front (3/4 plywood) (Novel rolling workbench - 6 measured totes) | 1 | crosscut | no |
| Top strip - right back (3/4 plywood) (Novel rolling workbench - 6 measured totes) | 1 | crosscut | no |
| Top strip - saw insert left (3/4 plywood) (Novel rolling workbench - 6 measured totes) | 1 | crosscut | no |
| Top strip - saw insert right (3/4 plywood) (Novel rolling workbench - 6 measured totes) | 1 | crosscut | no |
| Removable saw insert plate (3/4 plywood) (Novel rolling workbench - 6 measured totes) | 1 | crosscut | no |
| Folding wing leaf (3/4 plywood) (Novel rolling workbench - 6 measured totes) | 1 | crosscut | no |
| Drawer 1 front (3/4 plywood) (Novel rolling workbench - 6 measured totes) | 1 | crosscut | no |
| Drawer 1 bottom (1/2 plywood) (Novel rolling workbench - 6 measured totes) | 1 | crosscut | no |
| Drawer 1 side left (1/2 plywood) (Novel rolling workbench - 6 measured totes) | 1 | crosscut | no |
| Drawer 1 side right (1/2 plywood) (Novel rolling workbench - 6 measured totes) | 1 | crosscut | no |
| Drawer 1 back (1/2 plywood) (Novel rolling workbench - 6 measured totes) | 1 | crosscut | no |
| Drawer 2 front (3/4 plywood) (Novel rolling workbench - 6 measured totes) | 1 | crosscut | no |
| Drawer 2 bottom (1/2 plywood) (Novel rolling workbench - 6 measured totes) | 1 | crosscut | no |
| Hinged bay door (3/4 plywood) (Novel rolling workbench - 6 measured totes) | 1 | crosscut | no |

### Tool requirements

- ✅ owned **drill-driver** — Install 4 in swivel locking caster set (4); Install Adjustable leveling feet set of 4 (planning reference); Fabricate and install Lower tote shelf (3/4 plywood) (+25 more) (28 references)
- ✅ owned **tape-measure** — Install 4 in swivel locking caster set (4); Install Adjustable leveling feet set of 4 (planning reference); Fabricate and install Lower tote shelf (3/4 plywood) (+25 more) (28 references)
- ✅ owned **circular-saw** — Fabricate and install Lower tote shelf (3/4 plywood); Fabricate and install Upper tote shelf (3/4 plywood); Fabricate and install Drawer bay divider (3/4 plywood) (+37 more) (40 references)
- ✅ owned **square** — Fabricate and install Lower tote shelf (3/4 plywood); Fabricate and install Upper tote shelf (3/4 plywood); Fabricate and install Drawer bay divider (3/4 plywood) (+19 more) (22 references)

## Cut list (source parts for every manufactured piece)

| Part ID | Module | Description | Stock | Size (in) | Qty | Cut operations | From stock / buy | Stock IDs |
|---|---|---|---|---|---:|---|---|---|
| `cmp-part-leg-1` (3eb2d92a) | Novel rolling workbench - 6 measured totes | Leg 1 (2x4) | lumber 2x4 | 2x4 × 32 3/4" | 1 | crosscut | 1 / 0 | lbin-inv-inv_6_yj2t-1 |
| `cmp-part-leg-2` (3eb2d92a) | Novel rolling workbench - 6 measured totes | Leg 2 (2x4) | lumber 2x4 | 2x4 × 32 3/4" | 1 | crosscut | 1 / 0 | lbin-inv-inv_6_yj2t-1 |
| `cmp-part-leg-3` (3eb2d92a) | Novel rolling workbench - 6 measured totes | Leg 3 (2x4) | lumber 2x4 | 2x4 × 32 3/4" | 1 | crosscut | 1 / 0 | lbin-inv-inv_6_yj2t-2 |
| `cmp-part-leg-4` (3eb2d92a) | Novel rolling workbench - 6 measured totes | Leg 4 (2x4) | lumber 2x4 | 2x4 × 32 3/4" | 1 | crosscut | 1 / 0 | lbin-inv-inv_6_yj2t-2 |
| `cmp-part-shelf-lower` (3eb2d92a) | Novel rolling workbench - 6 measured totes | Lower tote shelf (3/4 plywood) | plywood 0.75" | 61" × 16 7/8" | 1 | crosscut | 1 / 0 | bin-inv-inv_1_lpg8-1 |
| `cmp-part-shelf-upper` (3eb2d92a) | Novel rolling workbench - 6 measured totes | Upper tote shelf (3/4 plywood) | plywood 0.75" | 61" × 16 7/8" | 1 | crosscut | 1 / 0 | bin-inv-inv_1_lpg8-2 |
| `cmp-part-divider` (3eb2d92a) | Novel rolling workbench - 6 measured totes | Drawer bay divider (3/4 plywood) | plywood 0.75" | 31 3/4" × 16 7/8" | 1 | crosscut | 1 / 0 | bin-inv-inv_1_lpg8-1 |
| `cmp-part-top-left` (3eb2d92a) | Novel rolling workbench - 6 measured totes | Top panel - tote bay (3/4 plywood) | plywood 0.75" | 63" × 24" | 1 | crosscut | 1 / 0 | bin-inv-inv_1_lpg8-1 |
| `cmp-part-top-rfront` (3eb2d92a) | Novel rolling workbench - 6 measured totes | Top strip - right front (3/4 plywood) | plywood 0.75" | 33" × 5" | 1 | crosscut | 1 / 0 | bin-inv-inv_1_lpg8-1 |
| `cmp-part-top-rback` (3eb2d92a) | Novel rolling workbench - 6 measured totes | Top strip - right back (3/4 plywood) | plywood 0.75" | 33" × 5" | 1 | crosscut | 1 / 0 | bin-inv-inv_1_lpg8-2 |
| `cmp-part-top-rinner` (3eb2d92a) | Novel rolling workbench - 6 measured totes | Top strip - saw insert left (3/4 plywood) | plywood 0.75" | 9" × 14" | 1 | crosscut | 1 / 0 | bin-inv-inv_1_lpg8-2 |
| `cmp-part-top-router` (3eb2d92a) | Novel rolling workbench - 6 measured totes | Top strip - saw insert right (3/4 plywood) | plywood 0.75" | 10" × 14" | 1 | crosscut | 1 / 0 | bin-inv-inv_1_lpg8-2 |
| `cmp-part-saw-insert` (3eb2d92a) | Novel rolling workbench - 6 measured totes | Removable saw insert plate (3/4 plywood) | plywood 0.75" | 14" × 14" | 1 | crosscut | 1 / 0 | bin-inv-inv_1_lpg8-2 |
| `cmp-part-wing` (3eb2d92a) | Novel rolling workbench - 6 measured totes | Folding wing leaf (3/4 plywood) | plywood 0.75" | 24" × 20" | 1 | crosscut | 1 / 0 | bin-inv-inv_1_lpg8-2 |
| `cmp-part-d1-front` (3eb2d92a) | Novel rolling workbench - 6 measured totes | Drawer 1 front (3/4 plywood) | plywood 0.75" | 24" × 11" | 1 | crosscut | 1 / 0 | bin-inv-inv_1_lpg8-2 |
| `cmp-part-d1-bottom` (3eb2d92a) | Novel rolling workbench - 6 measured totes | Drawer 1 bottom (1/2 plywood) | plywood 0.5" | 22" × 15" | 1 | crosscut | 1 / 0 | bin-inv-inv_2_ifpn-1 |
| `cmp-part-d1-left` (3eb2d92a) | Novel rolling workbench - 6 measured totes | Drawer 1 side left (1/2 plywood) | plywood 0.5" | 15" × 8" | 1 | crosscut | 1 / 0 | bin-inv-inv_2_ifpn-1 |
| `cmp-part-d1-right` (3eb2d92a) | Novel rolling workbench - 6 measured totes | Drawer 1 side right (1/2 plywood) | plywood 0.5" | 15" × 8" | 1 | crosscut | 1 / 0 | bin-inv-inv_2_ifpn-1 |
| `cmp-part-d1-back` (3eb2d92a) | Novel rolling workbench - 6 measured totes | Drawer 1 back (1/2 plywood) | plywood 0.5" | 21" × 8" | 1 | crosscut | 1 / 0 | bin-inv-inv_2_ifpn-1 |
| `cmp-part-d2-front` (3eb2d92a) | Novel rolling workbench - 6 measured totes | Drawer 2 front (3/4 plywood) | plywood 0.75" | 24" × 10" | 1 | crosscut | 1 / 0 | bin-inv-inv_1_lpg8-2 |
| `cmp-part-d2-bottom` (3eb2d92a) | Novel rolling workbench - 6 measured totes | Drawer 2 bottom (1/2 plywood) | plywood 0.5" | 22" × 14" | 1 | crosscut | 1 / 0 | bin-inv-inv_2_ifpn-1 |
| `cmp-part-door-leaf` (3eb2d92a) | Novel rolling workbench - 6 measured totes | Hinged bay door (3/4 plywood) | plywood 0.75" | 31" × 26" | 1 | crosscut | 1 / 0 | bin-inv-inv_1_lpg8-1 |

### Physical sheet cutting order (full straight cuts / guillotine) - separate from allocator cutOrder

Each plan is derived from the actual placed rectangles: cuts run straight across the remaining piece, each cut removes a kerf band, pieces are trimmed to finished size, and factory edges are only retained where a piece touches the stock edge. A placement that packs but is interlocked is reported as NOT producible; where a same-sheet guillotine-cuttable arrangement was found it was adopted and labelled re-arranged. This is a geometric saw-feasibility screen, not a machine program - confirm saw support, blade width and grain.

- Summary: **3 of 3** sheet stock copies producible by full straight cuts; 2 re-arranged from an interlocked allocator placement; 0 blocked as allocated.

| Sheet stock | Pieces | Feasible | Arrangement | Cuts | Split | Trim | Note / reason |
|---|---:|---|---|---:|---:|---:|---|
| Stock: 3/4 in plywood, 4 x 8 (Rack A) #1 | 5 | YES | re-arranged | 10 | 4 | 6 | Allocator placement was interlocked (not producible by full straight cuts); re-arranged to the same 5 pieces on the same 48.00 x 96.00 in stock, respecting grain-locked orientation. 10 full straight cut(s): 4 separating cut(s), 6 trim cut(s). Fence positions are measured from the factory left (x=0) and front (y=0) edges; every cut removes a 0.125 in kerf band. Confirm blade width, support and grain before cutting. |
| Stock: 3/4 in plywood, 4 x 8 (Rack A) #2 | 8 | YES | original placement | 14 | 7 | 7 | 14 full straight cut(s): 7 separating cut(s), 7 trim cut(s). Fence positions are measured from the factory left (x=0) and front (y=0) edges; every cut removes a 0.125 in kerf band. Confirm blade width, support and grain before cutting. |
| Stock: 1/2 in plywood, 4 x 8 (Rack A) #1 | 5 | YES | re-arranged | 10 | 4 | 6 | Allocator placement was interlocked (not producible by full straight cuts); re-arranged to the same 5 pieces on the same 48.00 x 96.00 in stock, respecting grain-locked orientation. 10 full straight cut(s): 4 separating cut(s), 6 trim cut(s). Fence positions are measured from the factory left (x=0) and front (y=0) edges; every cut removes a 0.125 in kerf band. Confirm blade width, support and grain before cutting. |

#### Stock: 3/4 in plywood, 4 x 8 (Rack A) #1 - 10 cut(s)

| # | Type | Axis | Fence / cut at (in) | Kerf (in) | Remaining piece before | Cut from | Note |
|---:|---|---|---:|---:|---|---|---|
| 1 | split | crosscut (horizontal) | 63.000 | 0.125 | 48.00 x 96.00 at (0.00, 0.00) | y = 63.000 in from factory edge | crosscut full 48.00 x 96.00 in piece at y=63.000 in (kerf 0.125 in): removes 3 piece(s) side 48.00 x 63.00 in and 2 piece(s) side 48.00 x 32.88 in |
| 2 | split | rip (vertical) | 24.000 | 0.125 | 48.00 x 63.00 at (0.00, 0.00) | x = 24.000 in from factory edge | rip full 48.00 x 63.00 in piece at x=24.000 in (kerf 0.125 in): removes 1 piece(s) side 24.00 x 63.00 in and 2 piece(s) side 23.88 x 63.00 in |
| 3 | split | rip (vertical) | 41.025 | 0.125 | 23.88 x 63.00 at (24.13, 0.00) | x = 41.025 in from factory edge | rip full 23.88 x 63.00 in piece at x=41.025 in (kerf 0.125 in): removes 1 piece(s) side 16.90 x 63.00 in and 1 piece(s) side 6.85 x 63.00 in |
| 4 | trim | crosscut (horizontal) | 61.000 | 0.125 | 16.90 x 63.00 at (24.13, 0.00) | y = 61.000 in from factory edge | trim piece to length 61.000 in: kerf band y=61.000..61.125 in; retains factory front edge (y=0) |
| 5 | trim | rip (vertical) | 46.150 | 0.125 | 6.85 x 63.00 at (41.15, 0.00) | x = 46.150 in from factory edge | trim piece to width 5.000 in: kerf band x=46.150..46.275 in |
| 6 | trim | crosscut (horizontal) | 33.000 | 0.125 | 5.00 x 63.00 at (41.15, 0.00) | y = 33.000 in from factory edge | trim piece to length 33.000 in: kerf band y=33.000..33.125 in; retains factory front edge (y=0) |
| 7 | split | rip (vertical) | 26.000 | 0.125 | 48.00 x 32.88 at (0.00, 63.13) | x = 26.000 in from factory edge | rip full 48.00 x 32.88 in piece at x=26.000 in (kerf 0.125 in): removes 1 piece(s) side 26.00 x 32.88 in and 1 piece(s) side 21.88 x 32.88 in |
| 8 | trim | crosscut (horizontal) | 94.125 | 0.125 | 26.00 x 32.88 at (0.00, 63.13) | y = 94.125 in from factory edge | trim piece to length 31.000 in: kerf band y=94.125..94.250 in; retains factory left edge (x=0) |
| 9 | trim | rip (vertical) | 43.025 | 0.125 | 21.88 x 32.88 at (26.13, 63.13) | x = 43.025 in from factory edge | trim piece to width 16.900 in: kerf band x=43.025..43.150 in |
| 10 | trim | crosscut (horizontal) | 94.875 | 0.125 | 16.90 x 32.88 at (26.13, 63.13) | y = 94.875 in from factory edge | trim piece to length 31.750 in: kerf band y=94.875..95.000 in; no factory edges retained |

- Retained factory edges: n_3eb2d92a:cmp-part-top-left#1: left edge (x=0), front edge (y=0); n_3eb2d92a:cmp-part-shelf-lower#1: front edge (y=0); n_3eb2d92a:cmp-part-door-leaf#1: left edge (x=0); n_3eb2d92a:cmp-part-top-rfront#1: front edge (y=0).
- Trim waste / potential offcut strips: 16.90 x 1.88 in, 1.73 x 63.00 in, 5.00 x 29.88 in, 26.00 x 1.75 in, 4.85 x 32.88 in, 16.90 x 1.00 in. None is reusable stock until measured and salvaged in the journal.

#### Stock: 3/4 in plywood, 4 x 8 (Rack A) #2 - 14 cut(s)

| # | Type | Axis | Fence / cut at (in) | Kerf (in) | Remaining piece before | Cut from | Note |
|---:|---|---|---:|---:|---|---|---|
| 1 | split | rip (vertical) | 16.900 | 0.125 | 48.00 x 96.00 at (0.00, 0.00) | x = 16.900 in from factory edge | rip full 48.00 x 96.00 in piece at x=16.900 in (kerf 0.125 in): removes 1 piece(s) side 16.90 x 96.00 in and 7 piece(s) side 30.98 x 96.00 in |
| 2 | trim | crosscut (horizontal) | 61.000 | 0.125 | 16.90 x 96.00 at (0.00, 0.00) | y = 61.000 in from factory edge | trim piece to length 61.000 in: kerf band y=61.000..61.125 in; retains factory left edge (x=0), front edge (y=0) |
| 3 | split | crosscut (horizontal) | 41.250 | 0.125 | 30.98 x 96.00 at (17.02, 0.00) | y = 41.250 in from factory edge | crosscut full 30.98 x 96.00 in piece at y=41.250 in (kerf 0.125 in): removes 4 piece(s) side 30.98 x 41.25 in and 3 piece(s) side 30.98 x 54.63 in |
| 4 | split | rip (vertical) | 41.025 | 0.125 | 30.98 x 41.25 at (17.02, 0.00) | x = 41.025 in from factory edge | rip full 30.98 x 41.25 in piece at x=41.025 in (kerf 0.125 in): removes 3 piece(s) side 24.00 x 41.25 in and 1 piece(s) side 6.85 x 41.25 in |
| 5 | split | crosscut (horizontal) | 20.000 | 0.125 | 24.00 x 41.25 at (17.02, 0.00) | y = 20.000 in from factory edge | crosscut full 24.00 x 41.25 in piece at y=20.000 in (kerf 0.125 in): removes 1 piece(s) side 24.00 x 20.00 in and 2 piece(s) side 24.00 x 21.13 in |
| 6 | split | crosscut (horizontal) | 31.125 | 0.125 | 24.00 x 21.13 at (17.02, 20.13) | y = 31.125 in from factory edge | crosscut full 24.00 x 21.13 in piece at y=31.125 in (kerf 0.125 in): removes 1 piece(s) side 24.00 x 11.00 in and 1 piece(s) side 24.00 x 10.00 in |
| 7 | trim | rip (vertical) | 46.150 | 0.125 | 6.85 x 41.25 at (41.15, 0.00) | x = 46.150 in from factory edge | trim piece to width 5.000 in: kerf band x=46.150..46.275 in |
| 8 | trim | crosscut (horizontal) | 33.000 | 0.125 | 5.00 x 41.25 at (41.15, 0.00) | y = 33.000 in from factory edge | trim piece to length 33.000 in: kerf band y=33.000..33.125 in; retains factory front edge (y=0) |
| 9 | split | rip (vertical) | 31.025 | 0.125 | 30.98 x 54.63 at (17.02, 41.38) | x = 31.025 in from factory edge | rip full 30.98 x 54.63 in piece at x=31.025 in (kerf 0.125 in): removes 1 piece(s) side 14.00 x 54.63 in and 2 piece(s) side 16.85 x 54.63 in |
| 10 | trim | crosscut (horizontal) | 55.375 | 0.125 | 14.00 x 54.63 at (17.02, 41.38) | y = 55.375 in from factory edge | trim piece to length 14.000 in: kerf band y=55.375..55.500 in; no factory edges retained |
| 11 | split | crosscut (horizontal) | 51.375 | 0.125 | 16.85 x 54.63 at (31.15, 41.38) | y = 51.375 in from factory edge | crosscut full 16.85 x 54.63 in piece at y=51.375 in (kerf 0.125 in): removes 1 piece(s) side 16.85 x 10.00 in and 1 piece(s) side 16.85 x 44.50 in |
| 12 | trim | rip (vertical) | 45.150 | 0.125 | 16.85 x 10.00 at (31.15, 41.38) | x = 45.150 in from factory edge | trim piece to width 14.000 in: kerf band x=45.150..45.275 in; no factory edges retained |
| 13 | trim | rip (vertical) | 45.150 | 0.125 | 16.85 x 44.50 at (31.15, 51.50) | x = 45.150 in from factory edge | trim piece to width 14.000 in: kerf band x=45.150..45.275 in |
| 14 | trim | crosscut (horizontal) | 60.500 | 0.125 | 14.00 x 44.50 at (31.15, 51.50) | y = 60.500 in from factory edge | trim piece to length 9.000 in: kerf band y=60.500..60.625 in; no factory edges retained |

- Retained factory edges: n_3eb2d92a:cmp-part-shelf-upper#1: left edge (x=0), front edge (y=0); n_3eb2d92a:cmp-part-wing#1: front edge (y=0); n_3eb2d92a:cmp-part-top-rback#1: front edge (y=0).
- Trim waste / potential offcut strips: 16.90 x 34.88 in, 1.73 x 41.25 in, 5.00 x 8.13 in, 14.00 x 40.50 in, 2.73 x 10.00 in, 2.73 x 44.50 in, 14.00 x 35.38 in. None is reusable stock until measured and salvaged in the journal.

#### Stock: 1/2 in plywood, 4 x 8 (Rack A) #1 - 10 cut(s)

| # | Type | Axis | Fence / cut at (in) | Kerf (in) | Remaining piece before | Cut from | Note |
|---:|---|---|---:|---:|---|---|---|
| 1 | split | rip (vertical) | 22.000 | 0.125 | 48.00 x 96.00 at (0.00, 0.00) | x = 22.000 in from factory edge | rip full 48.00 x 96.00 in piece at x=22.000 in (kerf 0.125 in): removes 2 piece(s) side 22.00 x 96.00 in and 3 piece(s) side 25.88 x 96.00 in |
| 2 | split | crosscut (horizontal) | 15.000 | 0.125 | 22.00 x 96.00 at (0.00, 0.00) | y = 15.000 in from factory edge | crosscut full 22.00 x 96.00 in piece at y=15.000 in (kerf 0.125 in): removes 1 piece(s) side 22.00 x 15.00 in and 1 piece(s) side 22.00 x 80.88 in |
| 3 | trim | rip (vertical) | 15.000 | 0.125 | 22.00 x 80.88 at (0.00, 15.13) | x = 15.000 in from factory edge | trim piece to width 15.000 in: kerf band x=15.000..15.125 in |
| 4 | trim | crosscut (horizontal) | 23.125 | 0.125 | 15.00 x 80.88 at (0.00, 15.13) | y = 23.125 in from factory edge | trim piece to length 8.000 in: kerf band y=23.125..23.250 in; retains factory left edge (x=0) |
| 5 | split | crosscut (horizontal) | 14.000 | 0.125 | 25.88 x 96.00 at (22.13, 0.00) | y = 14.000 in from factory edge | crosscut full 25.88 x 96.00 in piece at y=14.000 in (kerf 0.125 in): removes 1 piece(s) side 25.88 x 14.00 in and 2 piece(s) side 25.88 x 81.88 in |
| 6 | trim | rip (vertical) | 44.125 | 0.125 | 25.88 x 14.00 at (22.13, 0.00) | x = 44.125 in from factory edge | trim piece to width 22.000 in: kerf band x=44.125..44.250 in; retains factory front edge (y=0) |
| 7 | split | crosscut (horizontal) | 22.125 | 0.125 | 25.88 x 81.88 at (22.13, 14.13) | y = 22.125 in from factory edge | crosscut full 25.88 x 81.88 in piece at y=22.125 in (kerf 0.125 in): removes 1 piece(s) side 25.88 x 8.00 in and 1 piece(s) side 25.88 x 73.75 in |
| 8 | trim | rip (vertical) | 43.125 | 0.125 | 25.88 x 8.00 at (22.13, 14.13) | x = 43.125 in from factory edge | trim piece to width 21.000 in: kerf band x=43.125..43.250 in; no factory edges retained |
| 9 | trim | rip (vertical) | 37.125 | 0.125 | 25.88 x 73.75 at (22.13, 22.25) | x = 37.125 in from factory edge | trim piece to width 15.000 in: kerf band x=37.125..37.250 in |
| 10 | trim | crosscut (horizontal) | 30.250 | 0.125 | 15.00 x 73.75 at (22.13, 22.25) | y = 30.250 in from factory edge | trim piece to length 8.000 in: kerf band y=30.250..30.375 in; no factory edges retained |

- Retained factory edges: n_3eb2d92a:cmp-part-d1-bottom#1: left edge (x=0), front edge (y=0); n_3eb2d92a:cmp-part-d2-bottom#1: front edge (y=0); n_3eb2d92a:cmp-part-d1-left#1: left edge (x=0).
- Trim waste / potential offcut strips: 6.88 x 80.88 in, 15.00 x 72.75 in, 3.75 x 14.00 in, 4.75 x 8.00 in, 10.75 x 73.75 in, 15.00 x 65.63 in. None is reusable stock until measured and salvaged in the journal.

### Stock / sheet allocation summary

- **Stock: 3/4 in plywood, 4 x 8 (Rack A) #1** [inventory] — 48.000 × 96.000 in; used 4050.47 of 4608.00 sq in (87.9%); cut order: #1 Top panel - tote bay (3/4 plywood) [24.000×63.000]; #2 Lower tote shelf (3/4 plywood) [16.900×61.000]; #3 Hinged bay door (3/4 plywood) [26.000×31.000]; #4 Drawer bay divider (3/4 plywood) [16.900×31.750]; #5 Top strip - right front (3/4 plywood) [5.000×33.000]
- **Stock: 3/4 in plywood, 4 x 8 (Rack A) #2** [inventory] — 48.000 × 96.000 in; used 2641.90 of 4608.00 sq in (57.3%); cut order: #1 Upper tote shelf (3/4 plywood) [16.900×61.000]; #2 Folding wing leaf (3/4 plywood) [24.000×20.000]; #3 Top strip - right back (3/4 plywood) [5.000×33.000]; #4 Drawer 1 front (3/4 plywood) [24.000×11.000]; #5 Drawer 2 front (3/4 plywood) [24.000×10.000]; #6 Removable saw insert plate (3/4 plywood) [14.000×14.000]; #7 Top strip - saw insert right (3/4 plywood) [14.000×10.000]; #8 Top strip - saw insert left (3/4 plywood) [14.000×9.000]
- **Stock: 1/2 in plywood, 4 x 8 (Rack A) #1** [inventory] — 48.000 × 96.000 in; used 1046.00 of 4608.00 sq in (22.7%); cut order: #1 Drawer 1 bottom (1/2 plywood) [22.000×15.000]; #2 Drawer 2 bottom (1/2 plywood) [22.000×14.000]; #3 Drawer 1 back (1/2 plywood) [21.000×8.000]; #4 Drawer 1 side left (1/2 plywood) [15.000×8.000]; #5 Drawer 1 side right (1/2 plywood) [15.000×8.000]
- **Stock: Lumber 2x4 x 8 ft (Rack C) #1** [inventory] — 3.500 × 96.000 in; used 65.50 of 96.00 in (68.2%); leftover length 29.750 in; cut order: #1 Leg 1 (2x4) 32.750 in; #2 Leg 2 (2x4) 32.750 in
- **Stock: Lumber 2x4 x 8 ft (Rack C) #2** [inventory] — 3.500 × 96.000 in; used 65.50 of 96.00 in (68.2%); leftover length 29.750 in; cut order: #1 Leg 3 (2x4) 32.750 in; #2 Leg 4 (2x4) 32.750 in

### Material sourcing ledger (every cut part and hardware line resolves to stock, owned, or purchase)

| Part / module | Description | Qty | Stock | Purchase | Purchase item / stock regions |
|---|---|---:|---:|---:|---|
| Novel rolling workbench - 6 measured totes | Leg 1 (2x4) | 1 | 1 | 0 | lumber-2x4-96; lbin-inv-inv_6_yj2t-1 |
| Novel rolling workbench - 6 measured totes | Leg 2 (2x4) | 1 | 1 | 0 | lumber-2x4-96; lbin-inv-inv_6_yj2t-1 |
| Novel rolling workbench - 6 measured totes | Leg 3 (2x4) | 1 | 1 | 0 | lumber-2x4-96; lbin-inv-inv_6_yj2t-2 |
| Novel rolling workbench - 6 measured totes | Leg 4 (2x4) | 1 | 1 | 0 | lumber-2x4-96; lbin-inv-inv_6_yj2t-2 |
| Novel rolling workbench - 6 measured totes | Lower tote shelf (3/4 plywood) | 1 | 1 | 0 | sheet-plywood-3-4; bin-inv-inv_1_lpg8-1 |
| Novel rolling workbench - 6 measured totes | Upper tote shelf (3/4 plywood) | 1 | 1 | 0 | sheet-plywood-3-4; bin-inv-inv_1_lpg8-2 |
| Novel rolling workbench - 6 measured totes | Drawer bay divider (3/4 plywood) | 1 | 1 | 0 | sheet-plywood-3-4; bin-inv-inv_1_lpg8-1 |
| Novel rolling workbench - 6 measured totes | Top panel - tote bay (3/4 plywood) | 1 | 1 | 0 | sheet-plywood-3-4; bin-inv-inv_1_lpg8-1 |
| Novel rolling workbench - 6 measured totes | Top strip - right front (3/4 plywood) | 1 | 1 | 0 | sheet-plywood-3-4; bin-inv-inv_1_lpg8-1 |
| Novel rolling workbench - 6 measured totes | Top strip - right back (3/4 plywood) | 1 | 1 | 0 | sheet-plywood-3-4; bin-inv-inv_1_lpg8-2 |
| Novel rolling workbench - 6 measured totes | Top strip - saw insert left (3/4 plywood) | 1 | 1 | 0 | sheet-plywood-3-4; bin-inv-inv_1_lpg8-2 |
| Novel rolling workbench - 6 measured totes | Top strip - saw insert right (3/4 plywood) | 1 | 1 | 0 | sheet-plywood-3-4; bin-inv-inv_1_lpg8-2 |
| Novel rolling workbench - 6 measured totes | Removable saw insert plate (3/4 plywood) | 1 | 1 | 0 | sheet-plywood-3-4; bin-inv-inv_1_lpg8-2 |
| Novel rolling workbench - 6 measured totes | Folding wing leaf (3/4 plywood) | 1 | 1 | 0 | sheet-plywood-3-4; bin-inv-inv_1_lpg8-2 |
| Novel rolling workbench - 6 measured totes | Drawer 1 front (3/4 plywood) | 1 | 1 | 0 | sheet-plywood-3-4; bin-inv-inv_1_lpg8-2 |
| Novel rolling workbench - 6 measured totes | Drawer 1 bottom (1/2 plywood) | 1 | 1 | 0 | sheet-plywood-1-2; bin-inv-inv_2_ifpn-1 |
| Novel rolling workbench - 6 measured totes | Drawer 1 side left (1/2 plywood) | 1 | 1 | 0 | sheet-plywood-1-2; bin-inv-inv_2_ifpn-1 |
| Novel rolling workbench - 6 measured totes | Drawer 1 side right (1/2 plywood) | 1 | 1 | 0 | sheet-plywood-1-2; bin-inv-inv_2_ifpn-1 |
| Novel rolling workbench - 6 measured totes | Drawer 1 back (1/2 plywood) | 1 | 1 | 0 | sheet-plywood-1-2; bin-inv-inv_2_ifpn-1 |
| Novel rolling workbench - 6 measured totes | Drawer 2 front (3/4 plywood) | 1 | 1 | 0 | sheet-plywood-3-4; bin-inv-inv_1_lpg8-2 |
| Novel rolling workbench - 6 measured totes | Drawer 2 bottom (1/2 plywood) | 1 | 1 | 0 | sheet-plywood-1-2; bin-inv-inv_2_ifpn-1 |
| Novel rolling workbench - 6 measured totes | Hinged bay door (3/4 plywood) | 1 | 1 | 0 | sheet-plywood-3-4; bin-inv-inv_1_lpg8-1 |

| Hardware / item requirement | Needed | From stock | Owned qty applied | Still to buy | Unit | Supplies |
|---|---:|---:|---:|---:|---|---|
| 4 in swivel locking caster set (4 casters, 330 lb each) | 1 | 1 | 0 | 0 | set | 4 in swivel locking caster set (4) (Novel rolling workbench - 6 measured totes) |
| Adjustable leveling feet / glides, set of 4 (planning reference, approx. 1 in adjust range) | 1 | 0 | 0 | 1 | set | Adjustable leveling feet set of 4 (planning reference) (Novel rolling workbench  |
| Blum CLIP top BLUMOTION 155 deg concealed hinge 71B7550 (planning reference pair) | 2 | 0 | 0 | 2 | pair | Blum CLIP top 155 deg concealed hinges 71B7550 (planning ref) (Novel rolling wor |
| Exterior utility hinge pair | 2 | 0 | 0 | 2 | pair | Utility hinge pair for folding wing (planning) (Novel rolling workbench - 6 meas |
| Blum TANDEM 563H 18 in full-extension undermount runner pair, 100 lb class (planning reference) | 1 | 0 | 0 | 1 | pair | Blum TANDEM 563H 18 in undermount runner pair (planning ref) (Novel rolling work |
| 18 in side-mount ball-bearing drawer runner pair, 100 lb class (planning reference) | 1 | 0 | 0 | 1 | pair | 18 in side-mount ball-bearing runner pair (planning ref) (Novel rolling workbenc |

### Rejected / skipped stock — compatibility is checked BEFORE best-fit optimization

Cheap or tempting stock is deliberately rejected when material, actual section/thickness, length, grade, treatment, exposure or strength axis is incompatible. A larger profile is never silently ripped/planed; that requires an explicit resaw transformation with tool, kerf and remnant plan.

| Skipped stock copy | Kind | Reason | Affected cut units |
|---|---|---|---|
| Stock: 1/2 in plywood, 4 x 8 (Rack A) #1 (inv_2_ifpn#1) | sheet | thickness 0.5 in differs from required 0.75 in | 13 unit(s) |
| Stock: 1/4 in plywood, 4 x 8 (Rack A) #1 (inv_3_0vxz#1) | sheet | thickness 0.25 in differs from required 0.75 in | 13 unit(s) |
| Stock: 3/4 in exterior plywood, 4 x 8 (Rack A) #1 (inv_4_etss#1) | sheet | sheet material mismatch: required plywood, candidate is plywood-ext | 13 unit(s) |
| Stock: 7/16 in OSB sheathing, 4 x 8 (Rack B) #1 (inv_5_4gjz#1) | sheet | sheet material mismatch: required plywood, candidate is osb; thickness 0.438 in differs from required 0.75 in | 13 unit(s) |
| Stock: 3/4 in plywood, 4 x 8 (Rack A) #1 (inv_1_lpg8#1) | sheet | thickness 0.75 in differs from required 0.5 in | 5 unit(s) |
| Stock: 3/4 in plywood, 4 x 8 (Rack A) #2 (inv_1_lpg8#2) | sheet | thickness 0.75 in differs from required 0.5 in | 5 unit(s) |
| Stock: 1/4 in plywood, 4 x 8 (Rack A) #1 (inv_3_0vxz#1) | sheet | thickness 0.25 in differs from required 0.5 in | 5 unit(s) |
| Stock: 3/4 in exterior plywood, 4 x 8 (Rack A) #1 (inv_4_etss#1) | sheet | sheet material mismatch: required plywood, candidate is plywood-ext; thickness 0.75 in differs from required 0.5 in | 5 unit(s) |
| Stock: 7/16 in OSB sheathing, 4 x 8 (Rack B) #1 (inv_5_4gjz#1) | sheet | sheet material mismatch: required plywood, candidate is osb; thickness 0.438 in differs from required 0.5 in | 5 unit(s) |
| Stock: Lumber 2x6 x 8 ft (Rack C) #1 (inv_8_uhr2#1) | linear | larger profile 1.5 x 5.5 in cannot silently replace 1.5 x 3.5 in; an explicit permitted resaw transformation (tool, kerf and remnant plan) is required and is not enabled for this part | 4 unit(s) |
| Stock: Lumber 2x6 x 8 ft (Rack C) #2 (inv_8_uhr2#2) | linear | larger profile 1.5 x 5.5 in cannot silently replace 1.5 x 3.5 in; an explicit permitted resaw transformation (tool, kerf and remnant plan) is required and is not enabled for this part | 4 unit(s) |
| Stock: Lumber 2x2 x 8 ft (Rack C) #1 (inv_9_dp8g#1) | linear | cross-section 1.5 x 1.5 in is smaller than required 1.5 x 3.5 in | 4 unit(s) |
| Stock: Lumber 2x2 x 8 ft (Rack C) #2 (inv_9_dp8g#2) | linear | cross-section 1.5 x 1.5 in is smaller than required 1.5 x 3.5 in | 4 unit(s) |
| Stock: Lumber 2x2 x 8 ft (Rack C) #3 (inv_9_dp8g#3) | linear | cross-section 1.5 x 1.5 in is smaller than required 1.5 x 3.5 in | 4 unit(s) |
| Stock: Lumber 2x2 x 8 ft (Rack C) #4 (inv_9_dp8g#4) | linear | cross-section 1.5 x 1.5 in is smaller than required 1.5 x 3.5 in | 4 unit(s) |
| Stock: Lumber 1x4 x 8 ft (Rack C) #1 (inv_a_n2lr#1) | linear | cross-section 0.75 x 3.5 in is smaller than required 1.5 x 3.5 in | 4 unit(s) |
| Stock: Lumber 1x4 x 8 ft (Rack C) #2 (inv_a_n2lr#2) | linear | cross-section 0.75 x 3.5 in is smaller than required 1.5 x 3.5 in | 4 unit(s) |
| Stock: Lumber 1x6 x 8 ft (Rack C) #1 (inv_b_im1q#1) | linear | cross-section 0.75 x 5.5 in is smaller than required 1.5 x 3.5 in | 4 unit(s) |
| Stock: Treated 4x4 x 8 ft (Outdoor rack) #1 (inv_c_uiss#1) | linear | material mismatch: required lumber, candidate is treated-lumber; larger profile 3.5 x 3.5 in cannot silently replace 1.5 x 3.5 in; an explicit permitted resaw transformation (tool, kerf and remnant plan) is required and is not enabled for this part | 4 unit(s) |
| Stock: Treated 4x4 x 8 ft (Outdoor rack) #2 (inv_c_uiss#2) | linear | material mismatch: required lumber, candidate is treated-lumber; larger profile 3.5 x 3.5 in cannot silently replace 1.5 x 3.5 in; an explicit permitted resaw transformation (tool, kerf and remnant plan) is required and is not enabled for this part | 4 unit(s) |
| Stock: Cedar 1x6 x 8 ft (Rack D) #1 (inv_d_gs9j#1) | linear | material mismatch: required lumber, candidate is cedar; cross-section 0.75 x 5.5 in is smaller than required 1.5 x 3.5 in | 4 unit(s) |
| Stock: Cedar 1x6 x 8 ft (Rack D) #2 (inv_d_gs9j#2) | linear | material mismatch: required lumber, candidate is cedar; cross-section 0.75 x 5.5 in is smaller than required 1.5 x 3.5 in | 4 unit(s) |
| Stock: Cedar 1x6 x 8 ft (Rack D) #3 (inv_d_gs9j#3) | linear | material mismatch: required lumber, candidate is cedar; cross-section 0.75 x 5.5 in is smaller than required 1.5 x 3.5 in | 4 unit(s) |
| Stock: Cedar 1x6 x 8 ft (Rack D) #4 (inv_d_gs9j#4) | linear | material mismatch: required lumber, candidate is cedar; cross-section 0.75 x 5.5 in is smaller than required 1.5 x 3.5 in | 4 unit(s) |
| Stock: Cedar 1x6 x 8 ft (Rack D) #5 (inv_d_gs9j#5) | linear | material mismatch: required lumber, candidate is cedar; cross-section 0.75 x 5.5 in is smaller than required 1.5 x 3.5 in | 4 unit(s) |
| Stock: Cedar 1x6 x 8 ft (Rack D) #6 (inv_d_gs9j#6) | linear | material mismatch: required lumber, candidate is cedar; cross-section 0.75 x 5.5 in is smaller than required 1.5 x 3.5 in | 4 unit(s) |
| Stock: Cedar 1x4 x 8 ft (Rack D) #1 (inv_e_oyob#1) | linear | material mismatch: required lumber, candidate is cedar; cross-section 0.75 x 3.5 in is smaller than required 1.5 x 3.5 in | 4 unit(s) |
| Stock: Cedar 1x4 x 8 ft (Rack D) #2 (inv_e_oyob#2) | linear | material mismatch: required lumber, candidate is cedar; cross-section 0.75 x 3.5 in is smaller than required 1.5 x 3.5 in | 4 unit(s) |
| Stock: Cedar 1x4 x 8 ft (Rack D) #3 (inv_e_oyob#3) | linear | material mismatch: required lumber, candidate is cedar; cross-section 0.75 x 3.5 in is smaller than required 1.5 x 3.5 in | 4 unit(s) |
| Stock: Cedar 1x4 x 8 ft (Rack D) #4 (inv_e_oyob#4) | linear | material mismatch: required lumber, candidate is cedar; cross-section 0.75 x 3.5 in is smaller than required 1.5 x 3.5 in | 4 unit(s) |
| Stock: Cedar 2x2 x 8 ft (Rack D) #1 (inv_f_wm6x#1) | linear | material mismatch: required lumber, candidate is cedar; cross-section 1.5 x 1.5 in is smaller than required 1.5 x 3.5 in | 4 unit(s) |
| Stock: Cedar 2x2 x 8 ft (Rack D) #2 (inv_f_wm6x#2) | linear | material mismatch: required lumber, candidate is cedar; cross-section 1.5 x 1.5 in is smaller than required 1.5 x 3.5 in | 4 unit(s) |

_Stock-covered parts that need no purchase (for example floor deck panels cut from shop plywood) are listed above and in the cut list. A single purchase line for 1 board/package can cover multiple units after shop stock is consumed (for example 3 skids = 2 from stock + 1 bought); read the Stock and Purchase columns together before assuming an omission._

## One-trip shopping list (draft)

Store preference: **Lowe's — set your local store**. Supplier catalog entries default to Lowe's sample estimates. Contingency 10% and tax 0% are shown separately. **No live stock availability is claimed.**

### Hardware

- [ ] **18 in side-mount ball-bearing drawer runner pair, 100 lb class (planning reference)** — buy **1 × pair** (pack qty 1; 1 pair), needed 1 pair; unit price $17.98 (estimate), extended **$17.98**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=18%20in%20side-mount%20ball-bearing%20drawer%20runner%20pair%2C%20100%20lb%20class%20(planning%20reference)
  - Supplies: 18 in side-mount ball-bearing runner pair (planning ref) (Novel rolling workbench - 6 measured totes) ×1
  - Used by modules: Novel rolling workbench - 6 measured totes
  - Notes: PLANNING REFERENCE ONLY - 18 in nominal length, side-mount, 100 lb class full-extension claim summarized from generic listings; sample estimate. Verify current manufacturer instructions, screw pattern, side clearance (typically 1/2 in each side class), travel and load/cycle ratings before machining or ordering.
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **Adjustable leveling feet / glides, set of 4 (planning reference, approx. 1 in adjust range)** — buy **1 × set** (pack qty 1; 1 set), needed 1 set; unit price $18.98 (estimate), extended **$18.98**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=Adjustable%20leveling%20feet%20%2F%20glides%2C%20set%20of%204%20(planning%20reference%2C%20approx.%201%20in%20adjust%20range)
  - Supplies: Adjustable leveling feet set of 4 (planning reference) (Novel rolling workbench - 6 measured totes) ×1
  - Used by modules: Novel rolling workbench - 6 measured totes
  - Notes: PLANNING REFERENCE ONLY - sample estimate for four adjustable feet/glides; actual thread, base diameter, adjustment range and load rating must be confirmed against the product purchased and the measured floor slope.
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **Blum CLIP top BLUMOTION 155 deg concealed hinge 71B7550 (planning reference pair)** — buy **2 × pair** (pack qty 1; 2 pairs), needed 2 pairs; unit price $16.98 (estimate), extended **$33.96**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=Blum%20CLIP%20top%20BLUMOTION%20155%20deg%20concealed%20hinge%2071B7550%20(planning%20reference%20pair)
  - Supplies: Blum CLIP top 155 deg concealed hinges 71B7550 (planning ref) (Novel rolling workbench - 6 measured totes) ×2
  - Used by modules: Novel rolling workbench - 6 measured totes
  - Notes: PLANNING REFERENCE ONLY - values summarized as 155 deg opening, concealed 35 mm cup, overlay mounting; sample estimate. Current manufacturer installation instructions, drilling pattern, door thickness/weight limits, overlay table and fastener schedule have NOT been verified in this build. Verify the actual product label/instructions before drilling, ordering or claiming fit.
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **Blum TANDEM 563H 18 in full-extension undermount runner pair, 100 lb class (planning reference)** — buy **1 × pair** (pack qty 1; 1 pair), needed 1 pair; unit price $42.00 (estimate), extended **$42.00**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=Blum%20TANDEM%20563H%2018%20in%20full-extension%20undermount%20runner%20pair%2C%20100%20lb%20class%20(planning%20reference)
  - Supplies: Blum TANDEM 563H 18 in undermount runner pair (planning ref) (Novel rolling workbench - 6 measured totes) ×1
  - Used by modules: Novel rolling workbench - 6 measured totes
  - Notes: PLANNING REFERENCE ONLY - 18 in nominal length, undermount, 100 lb class full-extension reference; sample estimate. Current manufacturer instructions, locking-device drilling positions, drawer bottom groove/notch dimensions, side clearance and load/cycle ratings have NOT been verified in this build. Verify before machining or ordering.
  - Checklist: [ ] owned [ ] packed (persisted in project progress)
- [ ] **Exterior utility hinge pair** — buy **2 × pair** (pack qty 1; 2 pairs), needed 2 pairs; unit price $8.50 (estimate), extended **$17.00**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=Exterior%20utility%20hinge%20pair
  - Supplies: Utility hinge pair for folding wing (planning) (Novel rolling workbench - 6 measured totes) ×2
  - Used by modules: Novel rolling workbench - 6 measured totes
  - Notes: Sample catalog estimate (not live stock)
  - Checklist: [ ] owned [ ] packed (persisted in project progress)

### Tools already owned (not purchased)

`circular-saw`, `drill-driver`, `tape-measure`, `square`, `sawhorses`

### Cost summary

- Exact purchase subtotal (priced lines): **$129.92**
- Contingency (10% of subtotal): $12.99
- Estimated sales tax (0% placeholder): $0.00
- **Estimated store checkout (cash): $142.91**
- Budget: $400.00; remaining: **$257.09**
- Value of shop stock consumed at replacement cost: $210.48 (not cash outlay)
- Buying everything new instead would cost about $374.44; **cash saved by using inventory: $231.53**
- Inventory coverage: sheet yield 56.0%, linear yield 68.2%; sheet regions 3, linear regions 2.

### Pre-departure summary

- Unresolved prices: 0 line(s). Estimated (not live verified) prices: 5 line(s).
- Stock freshness: live availability not queried; 5 line(s) need store confirmation. Product identity without a price is labeled separately (see catalog entries verified 2026-12-27).
- Transport: No special transport issue identified from the purchase lines.
- Extra-trip risks: substitute out-of-stock sheet/board products only after rerunning the cut check; verify actual sheet dimensions and thickness before cutting; confirm door handing/rough opening if a shed door is purchased.

### Inventory used (deducted only when you explicitly apply usage)

- 4 in swivel locking caster set — used 1 set of 1 (0 left); value $39.98; supplies: 4 in swivel locking caster set (4) ×1
- Lumber 2x4 x 8 ft — used 2 boards of 6 (4 left); value $8.50; supplies: Leg 1 (2x4) (Novel rolling workbench - 6 measured totes) ×1; Leg 2 (2x4) (Novel rolling workbench - 6 measured totes) ×1; Leg 3 (2x4) (Novel rolling workbench - 6 measured totes) ×1; Leg 4 (2x4) (Novel rolling workbench - 6 measured totes) ×1
- 1/2 in plywood, 4 x 8 — used 1 sheet of 1 (0 left); value $46.00; supplies: Drawer 1 bottom (1/2 plywood) (Novel rolling workbench - 6 measured totes) ×1; Drawer 2 bottom (1/2 plywood) (Novel rolling workbench - 6 measured totes) ×1; Drawer 1 back (1/2 plywood) (Novel rolling workbench - 6 measured totes) ×1; Drawer 1 side left (1/2 plywood) (Novel rolling workbench - 6 measured totes) ×1; Drawer 1 side right (1/2 plywood) (Novel rolling workbench - 6 measured totes) ×1
- 3/4 in plywood, 4 x 8 — used 2 sheets of 2 (0 left); value $116.00; supplies: Top panel - tote bay (3/4 plywood) (Novel rolling workbench - 6 measured totes) ×1; Lower tote shelf (3/4 plywood) (Novel rolling workbench - 6 measured totes) ×1; Hinged bay door (3/4 plywood) (Novel rolling workbench - 6 measured totes) ×1; Drawer bay divider (3/4 plywood) (Novel rolling workbench - 6 measured totes) ×1; Top strip - right front (3/4 plywood) (Novel rolling workbench - 6 measured totes) ×1; Upper tote shelf (3/4 plywood) (Novel rolling workbench - 6 measured totes) ×1; Folding wing leaf (3/4 plywood) (Novel rolling workbench - 6 measured totes) ×1; Drawer 1 front (3/4 plywood) (Novel rolling workbench - 6 measured totes) ×1; Drawer 2 front (3/4 plywood) (Novel rolling workbench - 6 measured totes) ×1; Removable saw insert plate (3/4 plywood) (Novel rolling workbench - 6 measured totes) ×1; Top strip - right back (3/4 plywood) (Novel rolling workbench - 6 measured totes) ×1; Top strip - saw insert right (3/4 plywood) (Novel rolling workbench - 6 measured totes) ×1; Top strip - saw insert left (3/4 plywood) (Novel rolling workbench - 6 measured totes) ×1

## Illustrated build sequence (instructional draft — verify against approved plans and manufacturer instructions)

### 1. Install 4 in swivel locking caster set (4) 
Four casters share load; verify rating and locking on the measured slope.
- **Module:** Novel rolling workbench - 6 measured totes
- **Tools:** drill-driver, tape-measure
- **Hardware / consumables:** caster-4in-swivel-lock
- **Check measurement:** Confirm product identity, pack quantity, mounting positions and fastener schedule.
- **Caution:** Planning item only; confirm current manufacturer instructions and local requirements.

### 2. Install Adjustable leveling feet set of 4 (planning reference) 
Used to level the bench on the measured synthetic slope; actual thread/range/load rating must be verified against product.
- **Module:** Novel rolling workbench - 6 measured totes
- **Tools:** drill-driver, tape-measure
- **Hardware / consumables:** leveling-foot-set4
- **Check measurement:** Confirm product identity, pack quantity, mounting positions and fastener schedule.
- **Caution:** Planning item only; confirm current manufacturer instructions and local requirements.

### 3. Fabricate and install Leg 1 (2x4) 
Cut 1 2x4 board length(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Novel rolling workbench - 6 measured totes
- **Parts:** `cmp-part-leg-1`
- **Tools:** crosscut
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 4. Fabricate and install Leg 2 (2x4) 
Cut 1 2x4 board length(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Novel rolling workbench - 6 measured totes
- **Parts:** `cmp-part-leg-2`
- **Tools:** crosscut
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 5. Fabricate and install Leg 3 (2x4) 
Cut 1 2x4 board length(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Novel rolling workbench - 6 measured totes
- **Parts:** `cmp-part-leg-3`
- **Tools:** crosscut
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 6. Fabricate and install Leg 4 (2x4) 
Cut 1 2x4 board length(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Novel rolling workbench - 6 measured totes
- **Parts:** `cmp-part-leg-4`
- **Tools:** crosscut
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 7. Fabricate and install Lower tote shelf (3/4 plywood) 
Cut 1 plywood panel(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Novel rolling workbench - 6 measured totes
- **Parts:** `cmp-part-shelf-lower`
- **Tools:** circular-saw, tape-measure, square, drill-driver
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 8. Fabricate and install Upper tote shelf (3/4 plywood) 
Cut 1 plywood panel(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Novel rolling workbench - 6 measured totes
- **Parts:** `cmp-part-shelf-upper`
- **Tools:** circular-saw, tape-measure, square, drill-driver
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 9. Fabricate and install Drawer bay divider (3/4 plywood) 
Cut 1 plywood panel(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Novel rolling workbench - 6 measured totes
- **Parts:** `cmp-part-divider`
- **Tools:** circular-saw, tape-measure, square, drill-driver
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 10. Install Blum CLIP top 155 deg concealed hinges 71B7550 (planning ref) 
Install 2 x Blum CLIP top 155 deg concealed hinges 71B7550 (planning ref). Verify manufacturer instructions and actual product before ordering.
- **Module:** Novel rolling workbench - 6 measured totes
- **Tools:** drill-driver, tape-measure
- **Hardware / consumables:** blum-clip-top-155-71b7550
- **Check measurement:** Confirm product identity, pack quantity, mounting positions and fastener schedule.
- **Caution:** Planning item only; confirm current manufacturer instructions and local requirements.

### 11. Install Utility hinge pair for folding wing (planning) 
Install 2 x Utility hinge pair for folding wing (planning). Verify manufacturer instructions and actual product before ordering.
- **Module:** Novel rolling workbench - 6 measured totes
- **Tools:** drill-driver, tape-measure
- **Hardware / consumables:** utility-hinge-pair
- **Check measurement:** Confirm product identity, pack quantity, mounting positions and fastener schedule.
- **Caution:** Planning item only; confirm current manufacturer instructions and local requirements.

### 12. Install Blum TANDEM 563H 18 in undermount runner pair (planning ref) 
Install 1 x Blum TANDEM 563H 18 in undermount runner pair (planning ref). Verify manufacturer instructions and actual product before ordering.
- **Module:** Novel rolling workbench - 6 measured totes
- **Tools:** drill-driver, tape-measure
- **Hardware / consumables:** blum-tandem-563h-18
- **Check measurement:** Confirm product identity, pack quantity, mounting positions and fastener schedule.
- **Caution:** Planning item only; confirm current manufacturer instructions and local requirements.

### 13. Install 18 in side-mount ball-bearing runner pair (planning ref) 
Install 1 x 18 in side-mount ball-bearing runner pair (planning ref). Verify manufacturer instructions and actual product before ordering.
- **Module:** Novel rolling workbench - 6 measured totes
- **Tools:** drill-driver, tape-measure
- **Hardware / consumables:** side-mount-runner-18
- **Check measurement:** Confirm product identity, pack quantity, mounting positions and fastener schedule.
- **Caution:** Planning item only; confirm current manufacturer instructions and local requirements.

### 14. Fabricate and install Top panel - tote bay (3/4 plywood) 
Cut 1 plywood panel(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Novel rolling workbench - 6 measured totes
- **Parts:** `cmp-part-top-left`
- **Tools:** circular-saw, tape-measure, square, drill-driver
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 15. Fabricate and install Top strip - right front (3/4 plywood) 
Cut 1 plywood panel(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Novel rolling workbench - 6 measured totes
- **Parts:** `cmp-part-top-rfront`
- **Tools:** circular-saw, tape-measure, square, drill-driver
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 16. Fabricate and install Top strip - right back (3/4 plywood) 
Cut 1 plywood panel(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Novel rolling workbench - 6 measured totes
- **Parts:** `cmp-part-top-rback`
- **Tools:** circular-saw, tape-measure, square, drill-driver
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 17. Fabricate and install Top strip - saw insert left (3/4 plywood) 
Cut 1 plywood panel(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Novel rolling workbench - 6 measured totes
- **Parts:** `cmp-part-top-rinner`
- **Tools:** circular-saw, tape-measure, square, drill-driver
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 18. Fabricate and install Top strip - saw insert right (3/4 plywood) 
Cut 1 plywood panel(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Novel rolling workbench - 6 measured totes
- **Parts:** `cmp-part-top-router`
- **Tools:** circular-saw, tape-measure, square, drill-driver
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 19. Fabricate and install Removable saw insert plate (3/4 plywood) 
Removable insert plate only; actual saw mounting/bracket/blade clearance must be engineered for the specific circular saw.
- **Module:** Novel rolling workbench - 6 measured totes
- **Parts:** `cmp-part-saw-insert`
- **Tools:** circular-saw, tape-measure, square, drill-driver
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 20. Fabricate and install Folding wing leaf (3/4 plywood) 
Cut 1 plywood panel(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Novel rolling workbench - 6 measured totes
- **Parts:** `cmp-part-wing`
- **Tools:** circular-saw, tape-measure, square, drill-driver
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 21. Fabricate and install Drawer 1 front (3/4 plywood) 
Cut 1 plywood panel(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Novel rolling workbench - 6 measured totes
- **Parts:** `cmp-part-d1-front`
- **Tools:** circular-saw, tape-measure, square, drill-driver
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 22. Fabricate and install Drawer 1 bottom (1/2 plywood) 
Cut 1 plywood panel(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Novel rolling workbench - 6 measured totes
- **Parts:** `cmp-part-d1-bottom`
- **Tools:** circular-saw, tape-measure, square, drill-driver
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 23. Fabricate and install Drawer 1 side left (1/2 plywood) 
Cut 1 plywood panel(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Novel rolling workbench - 6 measured totes
- **Parts:** `cmp-part-d1-left`
- **Tools:** circular-saw, tape-measure, square, drill-driver
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 24. Fabricate and install Drawer 1 side right (1/2 plywood) 
Cut 1 plywood panel(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Novel rolling workbench - 6 measured totes
- **Parts:** `cmp-part-d1-right`
- **Tools:** circular-saw, tape-measure, square, drill-driver
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 25. Fabricate and install Drawer 1 back (1/2 plywood) 
Cut 1 plywood panel(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Novel rolling workbench - 6 measured totes
- **Parts:** `cmp-part-d1-back`
- **Tools:** circular-saw, tape-measure, square, drill-driver
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 26. Fabricate and install Drawer 2 front (3/4 plywood) 
Cut 1 plywood panel(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Novel rolling workbench - 6 measured totes
- **Parts:** `cmp-part-d2-front`
- **Tools:** circular-saw, tape-measure, square, drill-driver
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 27. Fabricate and install Drawer 2 bottom (1/2 plywood) 
Cut 1 plywood panel(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Novel rolling workbench - 6 measured totes
- **Parts:** `cmp-part-d2-bottom`
- **Tools:** circular-saw, tape-measure, square, drill-driver
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 28. Fabricate and install Hinged bay door (3/4 plywood) 
Cut 1 plywood panel(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Novel rolling workbench - 6 measured totes
- **Parts:** `cmp-part-door-leaf`
- **Tools:** circular-saw, tape-measure, square, drill-driver
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 29. Install motion hardware for wing 
Folding wing is approximated as a horizontal swing about a vertical hinge at the rear corner; actual fold-down bracket kinematics, stops, leg/support and load rating are NOT verified.
- **Module:** Novel rolling workbench - 6 measured totes
- **Tools:** drill-driver, tape-measure, square
- **Hardware / consumables:** utility-hinge-pair
- **Check measurement:** Operate through the full range and verify no binding or unintended contact; confirm hardware ratings against actual product data.
- **Caution:** Motion approximation may not reflect manufacturer kinematics; verify product instructions and access before assembly.

### 30. Install motion hardware for drawer 
Door must be opened first; runner motion is a linear approximation of Blum TANDEM 563H travel.
- **Module:** Novel rolling workbench - 6 measured totes
- **Tools:** drill-driver, tape-measure, square
- **Hardware / consumables:** blum-tandem-563h-18
- **Check measurement:** Operate through the full range and verify no binding or unintended contact; confirm hardware ratings against actual product data.
- **Caution:** Motion approximation may not reflect manufacturer kinematics; verify product instructions and access before assembly.

### 31. Install motion hardware for drawer2 
Side-mount runner motion is a linear approximation; verify current runner instructions and side clearance.
- **Module:** Novel rolling workbench - 6 measured totes
- **Tools:** drill-driver, tape-measure, square
- **Hardware / consumables:** side-mount-runner-18
- **Check measurement:** Operate through the full range and verify no binding or unintended contact; confirm hardware ratings against actual product data.
- **Caution:** Motion approximation may not reflect manufacturer kinematics; verify product instructions and access before assembly.

### 32. Install motion hardware for door 
Fixed-pivot hinge approximation; verify concealed hinge cup drilling, overlay, door weight and opening stops against current manufacturer instructions.
- **Module:** Novel rolling workbench - 6 measured totes
- **Tools:** drill-driver, tape-measure, square
- **Hardware / consumables:** blum-clip-top-155-71b7550
- **Check measurement:** Operate through the full range and verify no binding or unintended contact; confirm hardware ratings against actual product data.
- **Caution:** Motion approximation may not reflect manufacturer kinematics; verify product instructions and access before assembly.

## Physical journal / as-built record (independent of design undo)

- Physical journal entries: 0 (0 effective, 0 corrected).
- Cut units recorded: 0 cut, 0 short/damaged, 0 installed, 22 pending of 22.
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

_End of report — rev 1 — BuildWorks_
