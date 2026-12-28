# Round 5 numeric fixtures and invariants

Date: 2026-12-28. All values are inches/degrees unless stated. Asserted in `tests/round5.test.ts` and implemented in `src/engine/roofGeometry.ts`.

## 1. Independent reference rafter pair (pure geometry, no seat/overhang/trim)

Geometry: reference line through `(48, 0)` with slope `p/12` downward to the right; rafters terminate on the vertical faces of a centered `1.5 in` ridge board (`x = ±0.75`); eave end is a plumb cut at `x = 48`. `theta` = pitch angle; `rise` = top edge height at board face above reference; `refEdge` = reference-plane rafter edge length; `plumb` = vertical plumb-face length at the board face; `diff` = station difference.

| Pitch | theta (deg) | rise at board face | reference edge | plumb face | station diff (in) |
|---:|---:|---:|---:|---:|---:|
| 1:12 | 4.763642 | 3.9375 | 47.413779 | 5.519064 | 0.458333 |
| 3:12 | 14.036243 | 11.8125 | 48.704185 | 5.669270 | 1.375 |
| 4.5:12 | 20.556045 | 17.71875 | 50.463022 | 5.874003 | 2.0625 |
| 6:12 | 26.565051 | 23.625 | 52.827106 | 6.149187 | 2.75 |
| 9:12 | 36.869898 | 35.4375 | 59.062500 | 6.875000 | 4.125 |
| 12:12 | 45.000000 | 47.25 | 66.821591 | 7.778175 | 5.5 |

Invariants verified at every pitch: exact mirror pair; ridge board sits between the rafters; pairwise intersection areas `right∩left`, `right∩board`, `left∩board` < 1e-6 sq in; right rafter spans `x = 0.75 … 48`; top at board face = rise; lowest point = −plumb (eave bottom at plumb cut).

Deliberate undersized-interface test: at 12:12 with a virtual 2.0 in deep ridge, contact depth = 2.0 in of the 7.778 in plumb face (< 50% contact), proving the check is not hard-coded to pass. Mirrored/translated copies are tested via area XOR < 1e-6.

## 2. Production model sweep (`computeRoofModel`)

Sweep of supported pitches and member sizes asserts:
- each rafter finished profile is extruded through member width and emitted as a `prism` solid;
- cut-plan replay (blank polygon minus ordered cut waste polygons) reconstructs the stock profile with XOR area < 1e-4 sq in on both sides;
- every roof interface overlap area is 0 sq in after removing the four old exemption rules;
- pitch range 0.5–12 (the old 1–9 clamp is gone).

Derived demo values (`roof.ridge-joint`: 8×8 shed, 96 in walls, 4.5:12, 2×6 rafters @16 in, 2×8 ridge, 1.5 in ridge thickness, 12 in eave overhang, birdsmouth, plumb tails):
- support span 95.125 in; rake 0 in; angle 20.556°; slope ratio 0.375; reference apex y 128.147 in (total rise above wall top 105.75 in = 22.397 in; rise at ridge board face 17.719 in);
- ridge face contact 5.874 / 5.874 in (100%), deficit 0; signed face gaps 0.000 in; opposing rafter ends 1.5 in apart across the 1.5 in board;
- rafter blank length 65.342 in; rafter quantity 14; ridge length 95.125 in; gable height 22.397 in;
- bearing width 3.5 in (100% of plate), notch depth 1.229 in perpendicular (22.3% of 5.5 in rafter depth → 77.7% remaining), heel 4.562 in above plate;
- slope sheathing length 64.013 in; underside ridge gap 0.125 in; roof area 85.35 sq ft;
- `joint.status` = `verified`; roof checks emit only info `roof.ridge-gap` while the 8 analysis warnings are non-roof.

Pitch sweep observed values (2×6 rafters on 2×8 ridge, 96 in walls, 12 in eave overhang; also rendered in `evidence/pitch-sweep-contact-sheet.png` and `evidence/pitch-sweep.html`):

| Pitch | Angle (deg) | Blank (in) | Contact | Bearing (in) | Joint status | Roof warning codes |
|---:|---:|---:|---:|---:|---|---|
| 3:12 | 14.036 | 62.449 | 100.0% | 3.500 | verified | none |
| 4.5:12 | 20.556 | 65.342 | 100.0% | 3.500 | verified | none |
| 5:12 | 22.620 | 66.479 | 100.0% | 3.500 | verified | none |
| 6:12 | 26.565 | 68.994 | 100.0% | 3.075 | verified | none |
| 6.25:12 | 27.512 | 69.669 | 100.0% | 2.977 | verified | none |
| 9:12 | 36.870 | 78.188 | 100.0% | 2.292 | verified | none |
| 12:12 | 45.000 | 89.292 | 93.2% | 1.945 | verified-with-warning | `roof.ridge-face-insufficient` |
| 9:12, 2×8 on 2×10 | 36.870 | 79.500 | 100.0% | 3.021 | verified | none |

At 12:12 the 7.25 in deep 2×8 ridge face is short of the 7.778 in rafter plumb face (deficit 0.528 in, 93.2% contact), so the steep-pitch case surfaces an honest warning instead of clamping.

## 3. Undersized / failure cases

| Case | Expected result |
|---|---|
| 2×4 rafters on 2×4 ridge at 3:12 | warning `roof.ridge-face-insufficient`: ridge depth 3.500 vs required 3.608 in, contact 97.0%, deficit 0.108 in |
| 2×6 rafters on 2×6 ridge at 3:12 | warning: 5.500 vs 5.669 in, contact 97.0%, deficit 0.169 in |
| 2×6 rafters on 2×6 ridge at 12:12 | warning: 5.500 vs 7.778 in, contact 70.7%, deficit 2.278 in |
| 4.5:12 2×6 on 2×8 ridge | `verified`, no roof warning/error |
| `roofAssembly` other than `ridge-board` | `roof.assembly-unsupported` error + audit `ROOF_ASSEMBLY_UNSUPPORTED` |
| Birdsmouth over-cut (notch deeper than allowed) | `roof.notch-too-deep` / audit `ROOF_NOTCH_TOO_DEEP` |
| Insufficient plate bearing / ridge contact | `roof.bearing-insufficient` / `ROOF_BEARING_INSUFFICIENT`, `ROOF_RIDGE_FACE_INSUFFICIENT`, `ROOF_PHANTOM_BEARING` |
| Blank smaller than finished profile | `ROOF_BLANK_INSUFFICIENT` |
| Square box rafter substituted for finished prism | `ROOF_SQUARE_END_REPLACED` / `ROOF_PROFILE_MISMATCH` |

## 4. Auditor rejection matrix (mutating a clean native v2 roof packet)

Rejected with specific roof error codes: square-end replacement; wrong pitch (evidence vs project/angle); reversed handedness; wrong long point/station; over-deep notch; phantom bearing; shifted ridge; hidden clipping/profile mismatch; insufficient blank; stale plan; omitted machining step; insufficient ridge face/bearing; unsupported assembly. Valid controls accepted: clean native packet (0 roof findings), translated/rotated placement replica, frozen Round 3 v1 workshop packet (PASS 0/0). Old v2 packets without `roofEvidence` produce warning `ROOF_JOINT_EVIDENCE_MISSING`, never silent pass.

## 5. Owner before/after visual fixture (reproducible)

Same synthetic shed for both trees: 8×8 ft (96 in) footprint, 96 in walls, 3:12 gable, 2×4 rafters @16 in, 12 in eave overhang, 0 in gable overhang, framed floor, 36×80 in door, on a 240×240×144 in scenario pad (`placement x=120, y=0, z=191.95`).

- `fixtures/owner-fixture-r4-analysis.json` — generated by Round 4 (`687eb96`) engine: **85 solids**, roof solids are boxes/gable (no prism roof profiles).
- `fixtures/owner-fixture-r5-analysis.json` — generated by Round 5 engine: **85 solids**, roof/gable/side sheathing solids include finished prisms; adds checks `roof.ridge-face-insufficient` (warning) and `roof.ridge-gap` (info) for the legacy 2×4/2×4 roof.
- Normalized solid-list SHA-256 (geometry fields rounded to 1e-4, sorted): R4 `8a871c421570ad87`, R5 `097f39187425641c`. Re-running `scripts/build-roof-fixture.ts` in each worktree reproduced the fixture solids exactly (same hashes).

Each fixture is the `scene.solids` + `issues` + `projectParams` + `placement` + `space` extract from the real analysis (`analyzeWithoutSearch`), not hand-built meshes.
