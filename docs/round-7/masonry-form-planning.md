# Round 7 modular masonry and ICF planning

Two editable reusable components and new-project blueprints are available in
**Sheds & Structures**, neither eligible for construction release.

## CMU

[Basalite 2025 Washington/Oregon concrete products catalog, pp.62–63](https://basalite.com/resources/washington-oregon-concrete-products-catalog/#page=33),
retrieved 2026-12-28, identifies 8 × 8 × 16 nominal full units with actual
15.625 × 7.625 × 7.625 in outer dimensions and reference unit mass 40 lb;
8 × 8 × 8 nominal manufactured half units measure 7.625 in on each axis
and have reference mass 22 lb. This is manufacturer dimension evidence,
not Tennessee local availability, exact corner/end product, or a price.

Inputs: main nominal run, return nominal run (zero for straight), course
count, optional opening position and width, whole courses below and within
the opening. Eight-inch grid edits are explicit; invalid nonmodular input
is rejected, not rounded. The corner owner alternates each course. The
geometry is one actual outer-envelope box per purchased full/half unit,
with 3/8-in nominal joint spaces. Hollow-core internal dimensions are not
established; hollow-unit weight is sourced rather than calculated from a
solid concrete box. Mortar is not modeled as concrete occupying the cores,
and no mortar quantity is invented from gross joint space. Full/half
quantities reconcile a modular cell count, including the return, without
corner double counting or opening intrusion. No site machining is assumed.

Finite upper and lower geometric bounds deliberately limit the tool to
bounded planning. The default opening is only a reservation. No lintel,
bond beam, wall bracing, reinforcement, mortar schedule, grout cores,
foundation, waterproofing or drainage is designed. Corner end profile
and jamb/end selection need local material review. Unit-only weight is not
finished wall weight, and unknown costs remain unknown. Construction
is explicitly held by structural error issues.

## ICF

[Fox Blocks series](https://www.foxblocks.com/products/series), retrieved
2026-12-28, lists the 6-in concrete core straight form as 48-in length and
11.25-in overall width (5.33 sq ft face per form, supporting 16-in course
height) with 0.099 yd³ approximate concrete volume. Its 6-in core
90-degree corner form has 38-in main and 22-in return legs, 11.25-in
overall width and approximate 0.101 yd³ concrete volume. The idealized
cross section derives equal 2.625-in foam thicknesses from the overall and
core widths. Corner geometry uses the exterior leg lengths, alternating
long and short leg orientation. The independent geometric core volume of
the corner is approximately 0.1003 yd³, consistent with the manufacturer's
rounded quantity; this is not a claim of exact tie/interlock geometry.

Inputs: main and return runs (zero for straight), 16-in full courses,
opening position and width, whole courses below and within opening.
Actual reserved straight/corner forms are enumerated by course. Main and
return segments terminate at the appropriate alternating corner legs.
Each piece is represented by separate nonoverlapping EPS regions and
concrete-core reservation; ties/interlock details are deliberately
not invented. Straight segments use length reservations up to 48 in;
each partial segment consumes one full donor with remaining donor length
recorded. No offcut reuse is assumed. A donor reservation is not an
approved field-cut schedule: tie location, required minimum piece and
closure geometry may change the finished material count. End-joint phase
is staggered and preserved across opening interruption, but not asserted
as an engineered bond plan.

Geometric concrete-core volume excludes ties, pumping waste and overage.
A provisional concrete-core mass uses 145 lb/ft³ for illustrative quantity
planning; actual foam/ties/reinforcement mass is unverified and excluded.
No actual mix selection or volume purchase order is issued. The form lines
are manufacturer references, unknown price and regional stock. Corner
orientation and specific product still require confirmation.

Openings reserve volume only, not a supported buck, lintel or restraint.
Cut acceptance, form closures, reinforcement, footing, waterproofing,
bracing, pour design, local jurisdiction and load resistance are explicit
construction holds. The Tennessee state code references identified in
window-envelope-source-register.md do not resolve local application.

## Automated qualification

- round7-masonry.test.ts: four cases, including straight/L layout parity,
  alternating corners with no overlapping physical boxes, exact opening
  deduction, invalid inputs, and normal blueprint/edit/analyze path.
- round7-icf.test.ts: four cases, including manufacturer-reference straight
  geometry, alternating corner coverage and no rectangle intersections,
  partial-form donors, exact reserved opening-core volume subtraction,
  invalid inputs, blueprint/edit/analyze purchase quantities and held status.
- round7-envelope.test.ts: five independent rear-window fixture tests.

These tests establish planning geometry and quantity behavior, not physical
construction, thermal performance, masonry capacity, permits or compliance.
