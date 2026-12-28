# Round 7 roof physical-fit evidence

## Reproduction and correction

The default gable shed is a **planning candidate**, not a released construction packet. On the default 96 × 96 in footprint and 3:12 pitch the actual plumb face requires 5.6692702352 in against a 5.500 in 2×6 ridge face: 0.1692702352 in deficiency. That is not closed by an overlap-free mesh or a positive inventory balance. Geometry/fit, ordering, machining and assembly remain held. The default 47.875-in-wide panels with 0.125-in open seam cover 95.875 in, leaving 0.0625 in inset per gable; the default regular rafter stations also do not support both edges of the seam. All three hold mechanisms are independent.

A **deliberate footprint comparison**, not an automatic redesign, changes three settings together: ridge nominal to 2×8, depth to 143.875 in, and seam support to align-seams. For the shipped demonstration catalog this gives the following measured results:

| Quantity | Original | Compared candidate |
|---|---:|---:|
| Width × depth (in) | 96 × 96 | 96 × 143.875 |
| Ridge actual face depth (in) | 5.500 | 7.250 |
| Actual plumb face contact / required (in) | 5.500 / 5.6692702352 | 5.6692702352 / 5.6692702352 |
| Actual full panel span (in) | 95.875 | 143.875 |
| Projection per gable (in) | −0.0625 | 0 |
| Open seams | one per slope, unsupported by default stations | two per slope, backed by actual aligned rafters |
| Rafter count | 14 | 20 |
| Roof panel count | 4 | 6 |
| Inventory-adjusted draft sample grand total | $1,442.22 | $1,998.47 |

The revised rafters have actual paired stations at −70.75, −55.1667, −39.5833, −24, −8, 8, 24, 39.5833, 55.1667, 70.75 in. No bay exceeds 16 in and the seams at ±24 in have physical rafter stock, solids, cut occurrences and associated material schedule. 2×8 standard actual 1.5 × 7.25 in catalog stock is screened dimensionally; grade, product span and actual availability are not inferred. The comparison increases estimated cash cost by $556.25 and exceeds the $1,800 planning budget goal by $198.47. It is not an approved purchase. The narrower 96 × 95.875 option falls below the default hard 64 sq ft minimum; silently reducing that constraint is not acceptable. The explicit preview recomputes all quantities, cut requirements and constraints.

Independent roof holds are cleared **for this modeled comparison only**. Whole-project release remains separate and held pending actual site/load/product/connector/weather/code decisions. The code does not presume structural or local-code approval. Positive unsupported gable projection remains held (no fly rafters/outriggers are modeled), and built-up ridge connection remains held even with its two distinct, physically modeled plies. The installed-contact validator checks all expected physical members and each appropriate ridge ply, not aggregate contact. The auditor checks stock/cut/solid occurrence identities and dimensions, actual panel span, seam backing and hold evidence, and checks local box dimensions even if rotated.

## Verification

The R7 roof test file includes 4,800 deterministic geometry combinations (width, depth, pitch, overhang, tail and member section), independently checks crossed square tails against heel location, requires reconstruction of both valid profiles, rejects missing/rotated/shifted rafters and ridge plies, and challenges export evidence by deleting actual and declared occurrences, forging release holds and tampering rotated stock dimensions. It also tests 0/1/6/12 in projection, alternate measured and catalog panel dimensions, and ±1/16 in extent boundaries. This is a reconstructed 4,800-case grid; the archived Round 6 results describe the old sweep, but its source script is not in the supplied snapshot. No claim that the same exact inputs were rerun. Held roof templates return diagnostic HTML only (no full-size machining geometry or print action). Committed drawing exports bind the displayed revision and input fingerprint, and preview mode cannot silently export prior committed roof drawings.
