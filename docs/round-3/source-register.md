# Round 3 source register and claim status

Date: 2026-12-27. No new runtime package or external model/asset was downloaded or bundled in Round 3. Existing pinned React 19, Three.js 0.188, Express 5, JSZip, Vite, Vitest, TypeScript, tsx, lucide-react and Playwright-core (dev) remain.

## Guidance leads supplied in the assignment

The following leads were supplied in `BuildWorks-Round-3-DeepSeek.md`. This campaign did **not** fetch or read the live primary pages; they are recorded as unverified leads for any future water/thermal rule that claims code or program guidance. Nothing in this build cites them as an adopted rule or compliance approval.

| Lead | Intended topic | Status | Use in this build |
|---|---|---|---|
| https://basc.pnnl.gov/resource-guides/windows-and-doors-are-fully-flashed | Flashing of windows/doors, head/jamb/sill integration | unverified lead; not fetched | Only generic construction logic (head flashing over WRB, end dams, roof drip edge ≠ opening head flashing) labeled screening |
| https://basc.pnnl.gov/resource-guides/drainage-plane-behind-exterior-wall-cladding | Drainage plane/rainscreen behind cladding | unverified lead; not fetched | Generic drainage-gap/blocked-drain screening with explicit assumptions |
| https://bsesc.energy.gov/energy-basics/vapor-barriers | Vapor barriers/retarders, climate dependence | unverified lead; not fetched | No universal vapor barrier; Class II screening values marked assumptions and unresolved |
| https://www.energy.gov/energysaver/insulation | Insulation basics/R-values | unverified lead; not fetched | Planning R-per-inch values for generic material classes only, marked assumptions |
| https://www.tn.gov/commerce/fire/residential-permits/fire-residential-faqs.html | Tennessee residential permits FAQ | unverified lead; not fetched | Jurisdiction remains unresolved; no permit exemption is claimed |

## Engine data decisions (calculated/assumed, not code approval)

- **Water route screening** is defect- and layer-presence-based. No hydraulic capacity, drainage test or manufacturer installation instruction was adopted.
- **Thermal screening** uses explicit planning R-per-inch values: softwood framing/siding 1.25, OSB sheathing/deck 1.37, plywood finish 1.25, mineral wool batt 4.2 (wall R-15) and 4.18 (roof/floor R-23), EPS continuous 3.85, with stated framing fractions 15% wall / 12% roof / 13% floor. These are **assumptions**, not product data sheets or rated-assembly listings. No R-value is credited to ventilated air gaps or the roof vent channel.
- **Permeance values** (WRB 5, housewrap/membrane 1.0, roof felt/underlayment 0.6, shingles 0.4, EPS 1.8, OSB 2.0, siding 3.0, unknown = null) are Class/planning screening values and must be replaced with product-specific data before design reliance. Unknown permeance produces an UNRESOLVED drying assessment.
- **Weather/envelope catalog items** added in `src/engine/catalog.ts` (WRB roll, mineral wool bags, air-barrier membrane, interior plywood, drywall, EPS 1 in/2 in, pond liner, overflow kit, wick fabric, siding allowance) are **sample planning estimates** with invented-for-planning coverage values, not observed retail quotes or verified products.
- **Temperature/RH placeholders**: interior 68°F/40% RH, exterior 24°F/70% RH for the workshop example — preliminary only; all displayed as assumptions with missing site climate/code inputs.
- **Planter containment**: net reservoir calculations use actual planter/deck-box module parameters from `src/engine/components/planter.ts` / `deckbox.ts` formulas (interior medium area, 2 in bottom datum, 1.5 in rim), 12% reservoir displacement assumption for fabric/folded liner/gravel, 95 lb/cf loose gravel, 10% transient moisture (free-draining), 45% saturated medium water (water-retaining), 35% + reservoir (self-watering). These are screening assumptions, not measured/field-verified volumes or agronomic advice.

## Previously recorded sources still applicable

The Round 2 source register (`docs/round-2/source-register.md`) remains in force for LUS26Z nail/SD screw schedules, ESR-3096 conservative values, catalog snapshot dates, retail listing limits, and non-bundled research leads (Blum, TANDEM, Fox Blocks, DCA 6, Andersen, Sweet Home 3D, MakeHuman). Round 3 did not upgrade any of those leads to manufacturer-verified hardware or code adoption.

## Third-party/rights notes

- No new third-party code or assets were copied. The minimal single-page PDF writer and all floor-layout/layer/envelope/audit code are original to this repository.
- Fonts in generated SVG use system fallbacks (`Segoe UI, Arial, Helvetica, sans-serif`); no font file is embedded. PDF text is limited to the embedded JPEG page plus a UTF-16 title; it relies on the browser rasterization of the SVG for font rendering.
- No secret keys, private project data or local backups are published. Live pre-Round-3 backups remain under ignored `docs/round-2/backups/`.
