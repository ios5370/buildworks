# BuildWorks Round 2 / 2.2 campaign report

Run date: 2026-12-27. Workspace: local checkout (machine-specific path omitted; branch `round-2`; reference `e17b0bb`). No external AI key or live retailer feed was used. Round 2.2 supersedes Round 2 and 2.1 and retains their requirements; all earlier journeys remain in the qualification suite.

## 1. What changed and why it matters

| Risk the old version missed | What the new version does | Where to inspect |
|---|---|---|
| A face-mount hanger could be used with a same-length generic screw or a swapped fastener group and no rule stopped it | Connection library with exact LUS26Z schedules (10d nails and #9 SD9112/SD9212), face vs joist groups, lengths/diameters/counts, coating compatibility, double vs single-ply carrying member, 0.77 single-ply factor, conservative ESR-3096 screw values, demand vs allowable utilization, explicit failure/unresolved states and source/limits register | `Floor joist hanger detail — LUS26Z` → **Connections**; `docs/round-2/source-register.md` |
| `T_SHEATH`/thickness choices were hidden generator constants | Sheathing thickness and actual panel size are typed material inputs; a catalog edit/field measurement/store substitution override recomputes frame width, panel layout, cuts, purchases, checks, report and drawings. A different-thickness sheet on hand is never silently reinterpreted | Shed project → override via `setMaterialOverride`; tests in `tests/round2.test.ts` |
| Layer arithmetic, locked finishes and fixed-door interference were not modeled | Typed floor/finish buildup with exact layer arithmetic, fixed datum, locked/unlocked finished floor, rigid-envelope door interference, boundary-stop alternative, door-trim option, thinner-layer option, exterior framing datum, step check and moisture/product suitability kept as a separate unresolved decision | `Doorway floor buildup — what-if finishes` → **Build-up** and **Compare** |
| An internal module clash (old enclosure tray penetrated the back panel by 0.25 in) was skipped | Exact 3D SAT for rotated/pitched boxes; same-component pairs are checked; only explicit, bounded, pair-specific mating rules are allowed; casters are no longer skipped; mid-swing and reference-figure warnings are separate | `src/engine/geometry.ts`, `src/engine/clearances.ts`; tests |
| Clipping planes only hid pixels; no filled cut sections or printed caps | Solid section caps in 3D and print sheets from the same evaluated solids; coincident faces produce no cap; declared cavities remain open; multiple axes; caps never enter collision/takeoff | Workbench cutaway; print HTML; `src/engine/sections.ts` |
| Accepted shed shopping.csv omitted framing/sheathing/roofing fasteners, decking and looked like one skid | Explicit material-linked fastener takeoff (16d/10d framing, 8d sheathing, roofing nails, deck screws, structural joist-to-skid screws, with counts and stated box conversions); `shopping.csv` now includes stock/owned-covered rows and explains the 3-skid = 2 stock + 1 buy split; report carries a material sourcing ledger | `docs/examples/shed-tennessee-accepted/report.md`, `shopping.csv` |
| No physical history, cut-short recovery or single-use offcut guard | Append-only journal (`cut`, `short`, `install`, `salvage`, `measure`, `correct`, `recover`, `acquire`, `damage`, `return`), idempotent duplicate source IDs, compensating corrections, design undo independent of physical history, cut-short reallocation using unconsumed stock/offcuts then minimum extra purchase, unique offcut conservation, as-built measurements; export `physical-journal.json` | Shed → **Build log**; `src/engine/physical.ts` |
| “What if” edits immediately committed; no one-click alternate baskets | Clone-and-preview engine (`preview`, commit, discard, stale conflict), generated alternatives with full recompute, tradeoffs (unchanged, harder, measure now, next irreversible step), unknown-price lines excluded from known deltas and never treated as free | **Compare**, preview banner |
| Questions about a selected part had no grounded answers | Deterministic revision Q&A: why this part, can I use this, what if I own fasteners (exact pack/cost math + suggested owned quantity), what to inspect before closing, return-trip risks, measurements, floor/door trim question | Selection inspector **Ask**, chat local path, `/api/projects/:id/ask` |
| No populated workshop or human scale | Searchable palette (50 cards in a typical project): 27+ new presets for storage, tools, outlets/obstructions, vehicles, four human figures, reference stock boards/sheets and representative CMU units; favorites, recent, metric/alias search; drag/drop onto Plan or 3D; click-to-place; reference figures/materials are never purchases or construction collisions; procedural figures render in 3D and plan/elevation | **Palette**; `src/engine/catalog.ts`; `Empty garage space` |
| BOM and 3D were disconnected | Bidirectional **BOM view**: purchased/shop-stock cutting diagrams with dashed cut edges, kerf, trim, retained factory edges, remnant/waste, dimension labels, cut order, physical status; labeled physical units (`P017-1`), fabricated component list, cut sequence/retained-edge details, hardware/install links, exploded 3D slider, four-stage Materials → Fabrication → Assembly → Complete timeline; selecting a segment highlights its solids in 3D, and selecting a board in 3D highlights its BOM rows | Workbench → **BOM view** |
| Motion envelopes were only static clearance boxes | Interactive **Operate** tab: one pose transform drives actual moving solids (drawer box/front/pull, doors, bins, totes, enclosure tray, shed door) and per-pose collision checks; slider, slow playback, hold-at-max-safe, simultaneous second held motion, boundary/contact detection, first-contact bisection, uncertainty and fidelity labels; mid-swing obstacle can block while both endpoints are clear | **Operate**; `src/engine/mechanisms.ts` |

## 2. Real alternative baskets (actual numbers from the engine)

### LUS26Z connection bay — 12 hangers, six 2x6 joists × two ends, 16 in o.c., 8 ft simple span, 40 psf live + 10 psf dead
- Independently calculated demand: (40 + 10) psf × (16/12) ft × 8 ft = **533.33 lb per hanger**.
- Default SD screw schedule (`SD9112` face + `SD9212` joist, 4 each per hanger): 48 + 48 screws = one 100-pack of each; hangers 12 × $1.07 = $12.84; screws $15.78 + $21.58 = **$37.36**; known subtotal **$50.20**. ESR-3096 #9 floor allowable **990 lb**, utilization **53.9%**, status **VERIFIED within scope**. Exact hanger price is an observed Home Depot listing snapshot; Lowe's same-model listing snapshot was $1.98.
- Nail schedule (10d × 3 HDG, 4 face + 4 joist): 48 + 48 = 96 nails → 2 × 1 lb boxes (≈65 nails/lb; catalog price **UNKNOWN**). Known delta would look like −$41.10 only because the unknown-price nail line is excluded; the app flags `unknownPriceLines=1`, `unknownDelta=true`, `checkoutComplete=false`, and never calls it a saving.
- With a user-entered $2.00 nail box price the nail option is genuinely complete and cheaper; with a $60.00 price it is complete and loses on cash. This is tested in `tests/round2.test.ts`.
- Single-ply 2x carrying member: nail schedule switches to 10d × 1-1/2 face nails + 10d × 3 joist nails and **0.77 × table** (865 × 0.77 = **666.05 lb**, utilization 80.1% at 533.3 lb). A 700 lb demand fails. The screw schedule for single-ply is **UNRESOLVED**, not inherited.
- Wrong generic same-length screw, wrong diameter/length nail, swapped face/joist groups, mixed schedule, electro-galvanized nail coating: all **FAILED**. Coastal exposure: **UNRESOLVED**.

### Floor / finish buildup
- Baseline 3/4 + 3/8 + 1/8 + 3/8 = **1.625 in**; after 3/4 + 1/2 + 1/4 + 3/8 = **1.875 in**; both changes **+0.250 in**.
- Plywood-only change (underlayment back to 1/8): **1.750 in**, **+0.125 in**; initial 3/16 in door gap becomes +1/16 in, no interference.
- Both changes: gap becomes **−0.0625 in**, interference **0.0625 in (1/16 in)**. With base datum fixed and finished floor locked at 1.625 in, both locks cannot hold — **over-constrained** error.
- Alternate fixes verified: stop finish at opening (interference 0, gap 0.1875; localized 0.250 in transition strip $18.98 added to shopping), trim/raise door bottom (0.250 in; manufacturer trim allowance unresolved), thinner compatible layer (returns to 1.625 in, 0 errors), unlock floor, combined boundary + unlock (0 errors). Exterior wall sheathing referenced to unchanged framing: **delta 0.000 in — do not shorten**; switching reference to finished floor shows an unresolved height-trim warning of 0.250 in.
- Carpet suitability remains **UNRESOLVED** and separate from thickness math. No trim all the way around: only the opening/threshold transition and adjacent finish edge are affected.

### Shed fastener takeoff (8×8 default scenario, seeded shop stock)
- Sheathing nails: modeled panel counts → 1 lb boxes; roofing nails: 3 bundles × ~27 shingles × 4 nails +10% → 3 lb boxes; deck screws: 2 deck pieces over 7 joists → 1 box (5 lb, ≈350); joist-to-skid structural screws: 3 skids × 7 joists × 2 = 42 → 1 box of 50; 16d framing nails → 3 lb boxes; 10d rafter nails → 1 lb box. Exact counts are in each item description and report; these are planning allowances, **not** a sealed nailing/uplift schedule. Ridge/rafter uplift connectors, anchor bolts and continuous load path remain unresolved.
- Skids: 3 total, 2 covered by shop 4x4 stock, 1 bought; floor deck: 2 panels both from shop 3/4 plywood. `shopping.csv` now lists zero-buy stock-covered rows so those are not mistaken for omissions.

## 3. What can be trusted today

- Deterministic engine results, stock allocation, kerf/trim math, physical package rounding, observed vs estimate vs unknown price labels, revision stamps and export consistency (report/cut list/cut maps/drawings/ZIP).
- Exact checks inside the scoped model: connection geometry/fastener schedule/demand checks for the listed DF/SP cases; buildup arithmetic, lock conflicts and fixed-door rigid-envelope interference; 3D SAT collision checks for modeled solids; section cap areas; motion-pose collisions at sampled poses (with explicit uncertainty).
- Bidirectional labels/traceability: all views derive from the same `Analysis` + physical journal; no separate BOM or demo-only data source.

## 4. What will still send you back to the store / remains unverified

- No live retailer price/stock lookup. Connection prices are observed listing snapshots (retrieved 2026-12-27, direct pages returned 403); local store stock is unknown.
- No live AI provider call (no key present). In-app Q&A is deterministic revision Q&A, not free-form AI.
- Shed site/jurisdiction, wind/snow/seismic/soil/drainage/frost, permit/zoning, final exterior envelope/door/roof products, uplift connectors and sealed engineering review remain unresolved.
- Connection library covers only the LUS26Z example in depth; other straps/ties/bases/anchors are not implemented as verified schedules.
- Round 2.2 hardware-specific hinge/slide kinematics (Blum CLIP top 155° linkage, TANDEM 563H, a qualified side-mount slide) are **not implemented**; "Operate" uses illustrative linear translation/fixed-pivot rotation and labels that fidelity. Tool-body access ("can I drive the screw?") is not modeled in depth.
- Window framing/flashing and deck (DCA 6) design engines, CMU/ICF wall takeoff/mortar/grout/course solvers, and editable plan/kit import are **not implemented**. CMU presets are reference objects only, not a wall or structural takeoff.
- Drag/drop provides pointer placement and exact recompute on release, but there is no continuous ghost-provisional geometry/constraint preview during the drag, no align/distribute/face-snap tools and no multi-select. Figures have standing pose height/eye/elbow/reach metadata; seated/crouching/reaching poses and measured personal-profile editing UI are not implemented. Keyboard arrow nudging is not implemented.
- BOM cutting diagrams show placement-order cut edges/kerf/trim/retained edges/remnants, but do not yet certify a guillotine cut sequence or auto-return offcuts to inventory. Exploded view and motion pose are visual/analysis aids; "installed" status must be recorded physically.

## 5. Evidence map

- Automated: `npm test` → **58 tests** in 5 files (engine 16, acceptance/API 8, v2 10, round2 17, round22 7). Acceptance suite remains **21/21** checks.
- Browser: `node scripts/smoke-ui.mjs` → **53/53**; `node scripts/smoke-round22.mjs` → **41/41** on clean seeded data, zero console/page errors.
- Screenshots: `docs/screenshots/04…35` including `27-palette`, `28-garage-palette-figures`, `29-ask-selected-part`, `30-operate-drawer-exploded`, `31-bom-fabrication-linked`, `32-build-log-fabrication`, `33-connections-card`, `34-compare-preview`, `35-build-up-boundary`.
- Evidence JSON/logs: `docs/evidence/`.
- Sources and licenses: `docs/round-2/source-register.md`.
- Exact fixtures/commands: `docs/round-2/fixtures.md`.
- Export manifest: `docs/round-2/export-manifest.md`.
