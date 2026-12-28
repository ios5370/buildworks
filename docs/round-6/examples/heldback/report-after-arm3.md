# BuildWorks report — Held-back design: wall-mounted lumber rack

**Revision 4 · Custom / Blank · generated 12/27/2026, 9:33:34 PM · DRAFT — NOT FOR CONSTRUCTION**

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
| Stock allocation | **PASS** | All parts allocated | 0 sheet(s) / 2 board(s) allocated; sheet yield 0.0%, linear yield 87.5%. 1 inventory line(s) used, saving about $9.35 vs. buying all new. Every part is placed on a stock or purchased sheet/board with kerf accounted for. |
| Shopping completeness | **WARN** | Draft pricing / missing details | 1 purchase line(s); exact subtotal $18.50, checkout with 10% contingency and 0% tax ≈ $20.35. All lines have prices. 1 line(s) use sample estimates rather than verified live prices; 1 line(s) lack a product number. Quantities are computed from model parts, coverage rules, package rounding and inventory; tool needs are listed separately. |
| Local availability | **UNRESOLVED** | Needs store confirmation | Live stock was not queried from Lowe's or any retailer (no public store-inventory API is used). Every purchase line starts as availability "unknown"; confirm stock at your selected store or update the catalog after checking. 1 line(s) require a pre-trip stock confirmation. |
| Structural checks | **PASS** | Implemented checks pass | 0 implemented structural/safety checks pass. No structural warnings. Scope: bending deflection/stress of work surfaces, shelves, rafters and floor joists; caster, drawer-slide and wall-mount capacities; bearing pressure; tip-over restraint. Planning values only — not a sealed engineering review. |
| Jurisdictional review | **NA** | Not modeled for this project type | Jurisdictional/code review is not modeled for non-building projects. Check local requirements for your use (for example deck/balcony loads, rental/HOA rules, or equipment ventilation). |
| Tools & outsourced cuts | **PASS** | Tool list covered | Owned: Circular saw, Drill/driver, Tape measure & pencil, Framing square / speed square. All tools referenced by the build steps are marked owned. Field sheet cuts: 0 part(s) including 0 rip(s), 0 pure crosscut(s), 0 diagonal(s); field linear crosscuts: 6. Outsourced cuts needed with current tools: 0. |

## Inputs, constraints and unresolved information

- **Space:** 15 ft × 10 ft × 9 ft 2 in high (180 × 120 × 110 in).
- **Ergonomics:** user height 70 in; task general; work-zone depth 30 in; dominant hand right.
- **Intended loads:** work surface 100 lb; shelf 40 lb; drawer 30 lb; stored contents 100 lb; equipment 35 lb; wall hanging 50 lb; roof live 20 psf; floor live 40 psf; support bearing 150 psf.
- **Tools marked owned:** circular-saw, drill-driver, tape-measure, square.
- **Site:** (city/town unresolved), (county unresolved), Tennessee; jurisdiction resolved = false.

### Explicit constraints (preserved until edited)

_No explicit constraint chips recorded._

### Assumptions


### Unknowns / unresolved decisions

- **[OPEN]** **Wall anchor and arm load capacity not engineered** — Rack arms cantilever from a wall cleat; actual wall framing, fastener pull-out and arm bending capacity must be verified. Resolution needed: Confirm wall structure and load rating; add cleat blocking or additional arms if needed.

## Geometry, space and weights

- Top-level modules/nodes: 1; evaluated solids: 6; moving/access envelopes: 0; estimated modeled weight: 19.4 lb; usable footprint (shed or modules): 13.13 sq ft.
- Evaluated overall extents: x 54.00–126.00, y 58.25–61.75, z 34.50–60.75 in.
- **Held-back design: wall-mounted lumber rack with 5 arms** (composed.assembly): footprint 6 ft × 2 ft 2 1/4 in × 3 1/2 in high; weight 19.4 lb.

## Validation findings

Counts: **0 errors**, **0 warnings**, 1 passing, 1 informational.

### Errors (0)

_None._

### Warnings (0)

_None._

### Informational (1)

- **INFO · geometry · `composed.scope` — Composed assembly scope**  
  Composed assemblies flow through typed primitives to stock allocation, parts, solids, motions, steps, BOM, exports and the fabrication auditor. Supports, loads, hardware-specific drilling and code compliance remain subject to separate engineering checks; placeholder primitives block readiness.

### Passing checks (1)

- **PASS · inventory · `inventory.budget` — Estimated checkout within budget**  
  Estimated store checkout $20.35 vs. budget $400.00 (margin $379.65). Cash outlay is lower than buying everything new by about $9.35 thanks to shop inventory.

## Cutting exceptions and tool capability

- Full factory panels left intact: **0** panel part(s).
- Full factory panels needing only opening cutout(s): **0** part(s) (counted as sheet cuts).
- Sheet pieces requiring a crosscut only: 0; requiring a longitudinal rip: **0**; diagonal cuts: 0; notch cuts: 0; hole cuts: 0.
- Total sheet part units requiring any field sheet cut: **0**; linear board cut units: 6.

### Tool requirements

- ✅ owned **circular-saw** — Fabricate and install Wall cleat (2x4 x 72 in); Fabricate and install Rack arm 1 (2x4); Fabricate and install Rack arm 2 (2x4) (+9 more) (12 references)
- ✅ owned **tape-measure** — Fabricate and install Wall cleat (2x4 x 72 in); Fabricate and install Rack arm 1 (2x4); Fabricate and install Rack arm 2 (2x4) (+4 more) (7 references)
- ✅ owned **square** — Fabricate and install Wall cleat (2x4 x 72 in); Fabricate and install Rack arm 1 (2x4); Fabricate and install Rack arm 2 (2x4) (+3 more) (6 references)
- ✅ owned **drill-driver** — Fabricate and install Wall cleat (2x4 x 72 in); Fabricate and install Rack arm 1 (2x4); Fabricate and install Rack arm 2 (2x4) (+4 more) (7 references)

## Cut list (source parts for every manufactured piece)

| Part ID | Module | Description | Stock | Size (in) | Qty | Cut operations | From stock / buy | Stock IDs |
|---|---|---|---|---|---:|---|---|---|
| `cmp-part-cleat` (fb612766) | Held-back design: wall-mounted lumber rack with 5 arms | Wall cleat (2x4 x 72 in) | lumber 2x4 | 2x4 × 72" | 1 | crosscut | 1 / 0 | lbin-inv-inv_6_zdkt-1 |
| `cmp-part-arm-1` (fb612766) | Held-back design: wall-mounted lumber rack with 5 arms | Rack arm 1 (2x4) | lumber 2x4 | 2x4 × 18" | 1 | crosscut | 1 / 0 | lbin-inv-inv_6_zdkt-1 |
| `cmp-part-arm-2` (fb612766) | Held-back design: wall-mounted lumber rack with 5 arms | Rack arm 2 (2x4) | lumber 2x4 | 2x4 × 18" | 1 | crosscut | 1 / 0 | lbin-inv-inv_6_zdkt-2 |
| `cmp-part-arm-3` (fb612766) | Held-back design: wall-mounted lumber rack with 5 arms | Rack arm 3 (2x4) | lumber 2x4 | 2x4 × 24" | 1 | crosscut | 1 / 0 | lbin-inv-inv_6_zdkt-2 |
| `cmp-part-arm-4` (fb612766) | Held-back design: wall-mounted lumber rack with 5 arms | Rack arm 4 (2x4) | lumber 2x4 | 2x4 × 18" | 1 | crosscut | 1 / 0 | lbin-inv-inv_6_zdkt-2 |
| `cmp-part-arm-5` (fb612766) | Held-back design: wall-mounted lumber rack with 5 arms | Rack arm 5 (2x4) | lumber 2x4 | 2x4 × 18" | 1 | crosscut | 1 / 0 | lbin-inv-inv_6_zdkt-2 |

### Stock / sheet allocation summary

- **Stock: Lumber 2x4 x 8 ft (Rack C) #1** [inventory] — 3.500 × 96.000 in; used 90.00 of 96.00 in (93.8%); leftover length 5.250 in; cut order: #1 Wall cleat (2x4 x 72 in) 72.000 in; #2 Rack arm 1 (2x4) 18.000 in
- **Stock: Lumber 2x4 x 8 ft (Rack C) #2** [inventory] — 3.500 × 96.000 in; used 78.00 of 96.00 in (81.3%); leftover length 16.500 in; cut order: #1 Rack arm 3 (2x4) 24.000 in; #2 Rack arm 2 (2x4) 18.000 in; #3 Rack arm 4 (2x4) 18.000 in; #4 Rack arm 5 (2x4) 18.000 in

### Material sourcing ledger (every cut part and hardware line resolves to stock, owned, or purchase)

| Part / module | Description | Qty | Stock | Purchase | Purchase item / stock regions |
|---|---|---:|---:|---:|---|
| Held-back design: wall-mounted lumber rack with 5 arms | Wall cleat (2x4 x 72 in) | 1 | 1 | 0 | lumber-2x4-96; lbin-inv-inv_6_zdkt-1 |
| Held-back design: wall-mounted lumber rack with 5 arms | Rack arm 1 (2x4) | 1 | 1 | 0 | lumber-2x4-96; lbin-inv-inv_6_zdkt-1 |
| Held-back design: wall-mounted lumber rack with 5 arms | Rack arm 2 (2x4) | 1 | 1 | 0 | lumber-2x4-96; lbin-inv-inv_6_zdkt-2 |
| Held-back design: wall-mounted lumber rack with 5 arms | Rack arm 3 (2x4) | 1 | 1 | 0 | lumber-2x4-96; lbin-inv-inv_6_zdkt-2 |
| Held-back design: wall-mounted lumber rack with 5 arms | Rack arm 4 (2x4) | 1 | 1 | 0 | lumber-2x4-96; lbin-inv-inv_6_zdkt-2 |
| Held-back design: wall-mounted lumber rack with 5 arms | Rack arm 5 (2x4) | 1 | 1 | 0 | lumber-2x4-96; lbin-inv-inv_6_zdkt-2 |

| Hardware / item requirement | Needed | From stock | Owned qty applied | Still to buy | Unit | Supplies |
|---|---:|---:|---:|---:|---|---|
| Structural / ledger screws, 50 ct (length per connection) | 1 | 0 | 0 | 1 | box | Structural wall screws 50 ct (Held-back design: wall-mounted lumber rack with 5  |

### Rejected / skipped stock — compatibility is checked BEFORE best-fit optimization

Cheap or tempting stock is deliberately rejected when material, actual section/thickness, length, grade, treatment, exposure or strength axis is incompatible. A larger profile is never silently ripped/planed; that requires an explicit resaw transformation with tool, kerf and remnant plan.

| Skipped stock copy | Kind | Reason | Affected cut units |
|---|---|---|---|
| Stock: Lumber 2x6 x 8 ft (Rack C) #1 (inv_8_4emm#1) | linear | larger profile 1.5 x 5.5 in cannot silently replace 1.5 x 3.5 in; an explicit permitted resaw transformation (tool, kerf and remnant plan) is required and is not enabled for this part | 6 unit(s) |
| Stock: Lumber 2x6 x 8 ft (Rack C) #2 (inv_8_4emm#2) | linear | larger profile 1.5 x 5.5 in cannot silently replace 1.5 x 3.5 in; an explicit permitted resaw transformation (tool, kerf and remnant plan) is required and is not enabled for this part | 6 unit(s) |
| Stock: Lumber 2x2 x 8 ft (Rack C) #1 (inv_9_84ek#1) | linear | cross-section 1.5 x 1.5 in is smaller than required 1.5 x 3.5 in | 6 unit(s) |
| Stock: Lumber 2x2 x 8 ft (Rack C) #2 (inv_9_84ek#2) | linear | cross-section 1.5 x 1.5 in is smaller than required 1.5 x 3.5 in | 6 unit(s) |
| Stock: Lumber 2x2 x 8 ft (Rack C) #3 (inv_9_84ek#3) | linear | cross-section 1.5 x 1.5 in is smaller than required 1.5 x 3.5 in | 6 unit(s) |
| Stock: Lumber 2x2 x 8 ft (Rack C) #4 (inv_9_84ek#4) | linear | cross-section 1.5 x 1.5 in is smaller than required 1.5 x 3.5 in | 6 unit(s) |
| Stock: Lumber 1x4 x 8 ft (Rack C) #1 (inv_a_ii97#1) | linear | cross-section 0.75 x 3.5 in is smaller than required 1.5 x 3.5 in | 6 unit(s) |
| Stock: Lumber 1x4 x 8 ft (Rack C) #2 (inv_a_ii97#2) | linear | cross-section 0.75 x 3.5 in is smaller than required 1.5 x 3.5 in | 6 unit(s) |
| Stock: Lumber 1x6 x 8 ft (Rack C) #1 (inv_b_rgv0#1) | linear | cross-section 0.75 x 5.5 in is smaller than required 1.5 x 3.5 in | 6 unit(s) |
| Stock: Treated 4x4 x 8 ft (Outdoor rack) #1 (inv_c_tj6y#1) | linear | material mismatch: required lumber, candidate is treated-lumber; larger profile 3.5 x 3.5 in cannot silently replace 1.5 x 3.5 in; an explicit permitted resaw transformation (tool, kerf and remnant plan) is required and is not enabled for this part | 6 unit(s) |
| Stock: Treated 4x4 x 8 ft (Outdoor rack) #2 (inv_c_tj6y#2) | linear | material mismatch: required lumber, candidate is treated-lumber; larger profile 3.5 x 3.5 in cannot silently replace 1.5 x 3.5 in; an explicit permitted resaw transformation (tool, kerf and remnant plan) is required and is not enabled for this part | 6 unit(s) |
| Stock: Cedar 1x6 x 8 ft (Rack D) #1 (inv_d_ba6i#1) | linear | material mismatch: required lumber, candidate is cedar; cross-section 0.75 x 5.5 in is smaller than required 1.5 x 3.5 in | 6 unit(s) |
| Stock: Cedar 1x6 x 8 ft (Rack D) #2 (inv_d_ba6i#2) | linear | material mismatch: required lumber, candidate is cedar; cross-section 0.75 x 5.5 in is smaller than required 1.5 x 3.5 in | 6 unit(s) |
| Stock: Cedar 1x6 x 8 ft (Rack D) #3 (inv_d_ba6i#3) | linear | material mismatch: required lumber, candidate is cedar; cross-section 0.75 x 5.5 in is smaller than required 1.5 x 3.5 in | 6 unit(s) |
| Stock: Cedar 1x6 x 8 ft (Rack D) #4 (inv_d_ba6i#4) | linear | material mismatch: required lumber, candidate is cedar; cross-section 0.75 x 5.5 in is smaller than required 1.5 x 3.5 in | 6 unit(s) |
| Stock: Cedar 1x6 x 8 ft (Rack D) #5 (inv_d_ba6i#5) | linear | material mismatch: required lumber, candidate is cedar; cross-section 0.75 x 5.5 in is smaller than required 1.5 x 3.5 in | 6 unit(s) |
| Stock: Cedar 1x6 x 8 ft (Rack D) #6 (inv_d_ba6i#6) | linear | material mismatch: required lumber, candidate is cedar; cross-section 0.75 x 5.5 in is smaller than required 1.5 x 3.5 in | 6 unit(s) |
| Stock: Cedar 1x4 x 8 ft (Rack D) #1 (inv_e_4em7#1) | linear | material mismatch: required lumber, candidate is cedar; cross-section 0.75 x 3.5 in is smaller than required 1.5 x 3.5 in | 6 unit(s) |
| Stock: Cedar 1x4 x 8 ft (Rack D) #2 (inv_e_4em7#2) | linear | material mismatch: required lumber, candidate is cedar; cross-section 0.75 x 3.5 in is smaller than required 1.5 x 3.5 in | 6 unit(s) |
| Stock: Cedar 1x4 x 8 ft (Rack D) #3 (inv_e_4em7#3) | linear | material mismatch: required lumber, candidate is cedar; cross-section 0.75 x 3.5 in is smaller than required 1.5 x 3.5 in | 6 unit(s) |
| Stock: Cedar 1x4 x 8 ft (Rack D) #4 (inv_e_4em7#4) | linear | material mismatch: required lumber, candidate is cedar; cross-section 0.75 x 3.5 in is smaller than required 1.5 x 3.5 in | 6 unit(s) |
| Stock: Cedar 2x2 x 8 ft (Rack D) #1 (inv_f_iysk#1) | linear | material mismatch: required lumber, candidate is cedar; cross-section 1.5 x 1.5 in is smaller than required 1.5 x 3.5 in | 6 unit(s) |
| Stock: Cedar 2x2 x 8 ft (Rack D) #2 (inv_f_iysk#2) | linear | material mismatch: required lumber, candidate is cedar; cross-section 1.5 x 1.5 in is smaller than required 1.5 x 3.5 in | 6 unit(s) |

_Stock-covered parts that need no purchase (for example floor deck panels cut from shop plywood) are listed above and in the cut list. A single purchase line for 1 board/package can cover multiple units after shop stock is consumed (for example 3 skids = 2 from stock + 1 bought); read the Stock and Purchase columns together before assuming an omission._

## One-trip shopping list (draft)

Store preference: **Lowe's — set your local store**. Supplier catalog entries default to Lowe's sample estimates. Contingency 10% and tax 0% are shown separately. **No live stock availability is claimed.**

### Hardware

- [ ] **Structural / ledger screws, 50 ct (length per connection)** — buy **1 × box** (pack qty 1; 1 box), needed 1 box; unit price $18.50 (estimate), extended **$18.50**.
  - Supplier: Lowe's — sample estimate · Product # not confirmed · Availability: **unknown** (not live-checked)
  - Link: https://www.lowes.com/search?searchTerm=Structural%20%2F%20ledger%20screws%2C%2050%20ct%20(length%20per%20connection)
  - Supplies: Structural wall screws 50 ct (Held-back design: wall-mounted lumber rack with 5 arms) ×1
  - Used by modules: Held-back design: wall-mounted lumber rack with 5 arms
  - Notes: Sample catalog estimate (not live stock)
  - Checklist: [ ] owned [ ] packed (persisted in project progress)

### Tools already owned (not purchased)

`circular-saw`, `drill-driver`, `tape-measure`, `square`

### Cost summary

- Exact purchase subtotal (priced lines): **$18.50**
- Contingency (10% of subtotal): $1.85
- Estimated sales tax (0% placeholder): $0.00
- **Estimated store checkout (cash): $20.35**
- Budget: $400.00; remaining: **$379.65**
- Value of shop stock consumed at replacement cost: $8.50 (not cash outlay)
- Buying everything new instead would cost about $29.70; **cash saved by using inventory: $9.35**
- Inventory coverage: sheet yield 0.0%, linear yield 87.5%; sheet regions 0, linear regions 2.

### Pre-departure summary

- Unresolved prices: 0 line(s). Estimated (not live verified) prices: 1 line(s).
- Stock freshness: live availability not queried; 1 line(s) need store confirmation. Product identity without a price is labeled separately (see catalog entries verified 2026-12-27).
- Transport: No special transport issue identified from the purchase lines.
- Extra-trip risks: substitute out-of-stock sheet/board products only after rerunning the cut check; verify actual sheet dimensions and thickness before cutting; confirm door handing/rough opening if a shed door is purchased.

### Inventory used (deducted only when you explicitly apply usage)

- Lumber 2x4 x 8 ft — used 2 boards of 6 (4 left); value $8.50; supplies: Wall cleat (2x4 x 72 in) (Held-back design: wall-mounted lumber rack with 5 arms) ×1; Rack arm 1 (2x4) (Held-back design: wall-mounted lumber rack with 5 arms) ×1; Rack arm 3 (2x4) (Held-back design: wall-mounted lumber rack with 5 arms) ×1; Rack arm 2 (2x4) (Held-back design: wall-mounted lumber rack with 5 arms) ×1; Rack arm 4 (2x4) (Held-back design: wall-mounted lumber rack with 5 arms) ×1; Rack arm 5 (2x4) (Held-back design: wall-mounted lumber rack with 5 arms) ×1

## Illustrated build sequence (instructional draft — verify against approved plans and manufacturer instructions)

### 1. Fabricate and install Wall cleat (2x4 x 72 in) 
Cut 1 2x4 board length(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Held-back design: wall-mounted lumber rack with 5 arms
- **Parts:** `cmp-part-cleat`
- **Tools:** circular-saw, tape-measure, square, drill-driver
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 2. Fabricate and install Rack arm 1 (2x4) 
Cut 1 2x4 board length(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Held-back design: wall-mounted lumber rack with 5 arms
- **Parts:** `cmp-part-arm-1`
- **Tools:** circular-saw, tape-measure, square, drill-driver
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 3. Fabricate and install Rack arm 2 (2x4) 
Cut 1 2x4 board length(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Held-back design: wall-mounted lumber rack with 5 arms
- **Parts:** `cmp-part-arm-2`
- **Tools:** circular-saw, tape-measure, square, drill-driver
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 4. Fabricate and install Rack arm 3 (2x4) 
Cut 1 2x4 board length(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Held-back design: wall-mounted lumber rack with 5 arms
- **Parts:** `cmp-part-arm-3`
- **Tools:** circular-saw, tape-measure, square, drill-driver
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 5. Fabricate and install Rack arm 4 (2x4) 
Cut 1 2x4 board length(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Held-back design: wall-mounted lumber rack with 5 arms
- **Parts:** `cmp-part-arm-4`
- **Tools:** circular-saw, tape-measure, square, drill-driver
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 6. Fabricate and install Rack arm 5 (2x4) 
Cut 1 2x4 board length(s) to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.
- **Module:** Held-back design: wall-mounted lumber rack with 5 arms
- **Parts:** `cmp-part-arm-5`
- **Tools:** circular-saw, tape-measure, square, drill-driver
- **Check measurement:** Install 1 component(s) at the modeled positions; verify square, level, clearances and attachment to supports.
- **Caution:** Planning geometry only; verify loads, connections, supports and local code before construction.

### 7. Install Structural wall screws 50 ct 
Wall anchoring must be verified for actual wall construction and load; not engineered.
- **Module:** Held-back design: wall-mounted lumber rack with 5 arms
- **Tools:** drill-driver, tape-measure
- **Hardware / consumables:** structural-screws-50
- **Check measurement:** Confirm product identity, pack quantity, mounting positions and fastener schedule.
- **Caution:** Planning item only; confirm current manufacturer instructions and local requirements.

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

_End of report — rev 4 — BuildWorks_
