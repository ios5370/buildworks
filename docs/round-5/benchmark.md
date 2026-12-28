# Round 5 geometry-kernel benchmark and decision

Date: 2026-12-28. Machine: local Windows, Node v26.13.1, `win32`. Raw results: `docs/round-5/benchmark.json`. Reproduce with:

```powershell
npx tsx scripts/roof-geometry-benchmark.ts > docs/round-5/benchmark.json
```

## Candidates

| Candidate | Version / licence | Role |
|---|---|---|
| Native TypeScript planar polygon clipping + extrusion (`polygon-clipping` + own area/centroid/prism code) | `polygon-clipping` 0.15.7, MIT (runtime dependency) | Authoritative fabrication/clearance kernel |
| `three-bvh-csg` (mesh boolean on three.js BufferGeometry) | `three-bvh-csg` 0.0.19, MIT (devDependency only) | Evaluated alternative; not used at runtime |

Both packages were installed from the npm registry (`package-lock.json` pins resolved tarballs/integrity). Licences were read from the installed package metadata. No other geometry dependency was added. `three` 0.188.0 was already present.

## Measured results

All volumes in in³; analytic volume is exact area × thickness. CSG edges are counted on the triangulated result mesh (quantized vertex keys to 0.001 in); boundary edges are used by one triangle, non-manifold edges by more than two.

| Fixture | Analytic volume | Native volume (error) | Native ms | CSG volume (error) | CSG ms | CSG boundary edges | CSG non-manifold edges |
|---|---:|---:|---:|---:|---:|---:|---:|
| Concave seat/heel notch | 489.15 | 489.15 (0%) | 0.25 | 489.15 (0%) | 2.29 | 28 | 0 |
| Through-hole plate (4 holes) | 413.6312 | 413.6312 (0%) | 0.74 | 413.6312 (0%) | 48.88 | 1165 | 40 |
| Angled end cut | 478.5 | 478.5 (0%) | 0.08 | 478.5 (0%) | 0.72 | 3 | 0 |
| Production rafter (ridge plumb + tail plumb + birdsmouth notch) | 518.6067 | 518.6067 (0%) | 0.22 | 518.6067 (0%) | 2.27 | 37 | 0 |

Native production rafter reconstruction matched the blank + ordered-cut profile (`nativeReconstructionMatches: true`).

## Decision

- **Chosen: native planar clipping + extrusion.** The roof members are planar profiles extruded through a member width; the exact area/orientation/overlap math is what fabrication, clearance and the auditor need. It is exact in area, 4–90× faster here, deterministic in plain Node, and produces closed prism solids directly without mesh repair.
- **Not chosen as the base kernel: `three-bvh-csg`.** It gave exact volumes on these fixtures but was much slower and returned meshes with boundary/non-manifold edges (especially with holes and concave outlines), which is unsuitable as the source of truth for cut lists, clearance zero-overlap proofs or independent audit replay. Keeping it as a devDependency lets the benchmark be rerun; it is not imported by runtime code.
- **Limits of this benchmark:** four bounded planar fixtures, single machine, timing is informational not statistically rigorous. It is not a general verdict on CSG for non-planar or multi-body problems. If a future feature genuinely needs non-planar solids (e.g. compound curved cuts), CSG can be reconsidered behind the same finished-profile contract while native profiles remain authoritative for planar members.
