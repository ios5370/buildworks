# BuildWorks Round 5 report — Shed roof joint repair from one finished-geometry source

Date: 2026-12-27/28. Local branch `round-5`, created from Round 4 `687eb96`. Nothing was pushed, merged, published or reset against live data. Round 5 candidate runs on **http://127.0.0.1:8788** with an **isolated migrated copy** of the workspace; the original `data/buildworks.json` is untouched (Round 4's 12-project state) and Round 4 remains launchable from branch `round-4` / the comparison worktree.

## 1. What was wrong, and why the old model produced it

Owner screenshots (`docs/round-5/evidence/owner-overlap.webp`, `owner-overlap2.webp`):

| Owner-visible defect | Physical root cause in Round 4 | Why tests/checks missed it |
|---|---|---|
| Square side-wall sheathing corner pokes past the sloped eave/roof interface | Roof parts were independent rotated **rectangular boxes**; side-wall sheathing was a **rectangle to wall-top**; nothing trimmed the wall sheathing to the roof underside or made the rafter top edge the roof reference plane | Four roof-specific overlap exemptions in `clearances.ts` suppressed roof-vs-sheathing/rafter collisions; geometry checks only compared generic boxes |
| Crossing outlines / X at the gable peak from opposing rafters and ridge | Both rafters were boxes extending into the ridge zone with **all 12 box edges outlined** (`shape: 'box'`), so corners crossed at the peak; no explicit ridge board face, no plumb-cut profile, no termination at a board face | No profile existed to audit; cut list only carried a rectangular blank length; no independent roof geometry check |
| Pitch changes were not geometrically linked | Slider previewed numbers/camera without a committed finished-profile model; sections/drawings were schematic | No single authoritative finished-shape source to compare preview, commit, 3D, section, manifest and audit |

**Largest unpredicted finding:** with the exemptions removed and rafters rebuilt as finished prisms, the *default same-size ridge board* is genuinely insufficient at several pitches. At 3:12 a 2×4 rafter plumb face against a 2×4 ridge leaves a **0.108 in face deficit (97.0% contact)**; a 2×6 on a 2×6 leaves **0.169 in (97.0%)**; at 12:12 the 2×6 rafter plumb face is **7.778 in** while a 2×6 ridge is only 5.5 in deep (**2.278 in deficit, 70.7% contact**). The software now warns honestly (`roof.ridge-face-insufficient`, audit `ROOF_RIDGE_FACE_INSUFFICIENT`) instead of clamping silently. As a result the accepted Tennessee shed (2×4 / 2×4 defaults) now shows structural status **warn**, and the acceptance test asserts that warning. The new demo uses a 2×8 ridge under 2×6 rafters and is clean (`verified`).

## 2. One authoritative finished-geometry source

`src/engine/roofGeometry.ts` (pure TypeScript + `polygon-clipping` 0.15.7 MIT):

**Datums** — ridge center `x = 0`; support (plate) lines at `x = ±frameWidth/2`; seat datum `y = wallTop` at the top of the wall plate; **roof reference plane = finished rafter top edge**; ridge top is flush with rafter tops at the board faces; ridge board is vertical and centered, thickness `ridgeThickness` (default 1.5 in). Every member gets a closed 2D finished profile in a shared transverse plane, then is extruded through its width. Vertices, outlines, areas, clearances, sections, drawings, manifest, cut list, OBJ export and auditor all read the same profile.

**Members**
- **Ridge board**: explicit plumb-cut rectangle (`2×8` = 7.25 in deep in the demo), top flush with the rafter top reference line at the faces.
- **Left / right rafters**: finished polygons with ridge-end plumb cut terminated exactly on the **opposite ridge board faces** (`x = ±0.75 in`), birdsmouth seat + heel notch only when `rafterSeat = 'birdsmouth'` (derived from plate width, pitch and rafter depth — never automatic on unrelated details), and plumb or square tail per `tailCut`.
- **Roof sheathing / covering**: square-cut panels perpendicular to the roof plane; underside stops short of the ridge at a specified gap (`0.125 in` default underside gap; `roof.ridge-gap` info/warning) and covering sits on top; exposed edges are real prism faces, not box edges.
- **Gable infill**: one pentagon following the **roof underside**, not a triangle to a box peak.
- **Side-wall sheathing**: side wall sheathing top **trimmed to the rafter underside line** at the wall plane (so the square corner no longer pokes above the eave/roof interface).
- **Assembly methods**: only `ridge-board` is verified. `structural-ridge-beam`, `rafter-pair-direct`, `beam-supported`, `engineered-truss` produce `roof.assembly-unsupported` / audit `ROOF_ASSEMBLY_UNSUPPORTED`; they are labelled unsupported, not imitated.

**Checks in the model** (`Analysis.roof.checks`): profile continuity, non-overlap, ridge face sufficiency against rafter plumb face (with contact ratio and deficit), bearing on the plate (`bearingWidthIn` vs minimum), birdsmouth notch depth/remaining throat (`roof.notch-too-deep`), blank length, pitch range 0.5–12, deck/sheathing coverage. Demo (`roof.ridge-joint`): 4.5:12, 2×6 rafters on 2×8 ridge, 8×8 shed, 96 in walls — `verified`, 8 warnings (all non-roof; OSB evidence etc.), 16 qualification warnings in audit, 0 errors.

**Clearances / collisions**: the four old roof exemptions in `src/engine/clearances.ts` were removed. Roof solids are `shape: 'prism'` with a relative `profile`; clearance overlap is now exact 2D polygon intersection area × Z thickness. All roof interface overlaps in the sweep (rafter↔ridge left/right, rafter↔rafter, rafter↔sheathing, sheathing↔sheathing, gable↔sheathing, wall sheathing↔rafter, rafter↔plate) are **0 sq in**. Keeping the old rectangular rafter box now fails the clearance check (unit test).

## 3. Live pitch control, linked section and wall-seat detail

- Roof panel slider (`data-pitch-slider`, 0.5–12 in 0.5 steps) and exact input (`data-pitch-exact`, decimals) show exact rise per 12 and angle (e.g. `4.5 : 12 = 20.556°`, slope ratio, ridge apex).
- **Drag = live preview only**: key/mouse move calls the preview path; the committed project and revision do not change during the drag (`data-roof-preview="1"`), while the linked ridge section, readouts, fabrication cut lengths and 3D preview recompute live.
- **Release/commit** calls a separate `commitPitchValue` (fresh preview + typed `setNodeParam` batch) which creates one revision, recalculates geometry/evidence/audit, and clears the preview marker. Selection and camera are preserved; a blocked edit keeps the last accepted geometry.
- **Linked transverse ridge section** (SVG, normal to ridge, mid-depth, real finished profiles): both rafters, ridge board, plumb cuts, seat, heel, tail cut, signed gaps, support span, ridge/thickness/rise dimensions, contact percentages, angle. Height-bounded in the live card so it stays visible beside the pitch control at 1366×768 and 1680×1050.
- **Wall-seat detail** SVG shows plate, trimmed wall sheathing, rafter seat/heel and signed gaps.
- **Inspect views** (`Peel roof`, `Restore complete roof`, `Ridge isolated`, `Left rafter`, `Right rafter`, `Eave seat`, `Gable end`) are visual-only: they hide non-target solids, select the actual solid in the inspector, and never edit the model. Deep link `/?mode=roof&roof=peel-roof`.
- Routes: `/api/projects/:id/roof/ridge-section.svg`, `/wall-seat.svg`, `/rafter-fabrication.svg?side=left|right`, `/rafter-template?side=...`; export bundle adds six roof files.

## 4. Rafter fabrication and 1:1 template

Each rafter is fabricated from a **purchased rectangular blank** (2×6 blank envelope, 65.342 in for the demo, plus trim/kerf accounting in the stock plan) and expressed in **stock-local ordered cuts**:
1. Ridge-end plumb cut — angle from square, blade bevel 0° (miter saw / circular saw with speed square), waste polygon and removed area;
2. Birdsmouth seat + heel notch — localized stopped cut, cut lines, depth and remaining throat, field check;
3. Tail plumb cut (or square);
with station positions, long point/short point, station difference (2.063 in demo), saw kerf, stock allowance, retained factory edge note, blade bevel vs miter angle separated, tool/field-check notes and caveats (e.g. do not over-cut the notch; verify plate width and bearing).

The independent **cut replay** starts from the blank polygon and subtracts each ordered waste polygon. Every demo/sweep rafter reconstructs the emitted finished profile with XOR area < 1e-4 sq in. The printable **1:1 template HTML** draws the blank/profile/cut stations in true inches with a 6 in **calibration bar** and print instructions (verify bar = 6 in, 100% scale, no fit-to-page). It is a fabrication aid, not a certified machine program.

## 5. Independent auditor (`src/audit/fabricationAudit.ts`, plain Node, no runtime imports)

The manifest format stays version `2` with optional `roofEvidence` (legacy v1 packets unchanged, frozen Round 3 workshop control still PASS 0/0; old v2 packets without roof evidence get a warning instead of a silent pass).

The auditor independently:
- re-derives pitch angle and reference-plane values and compares with the emitted model;
- rebuilds each rafter polygon from blank + ordered cuts using its own planar polygon replay (independent of the generator's replay), compares against the profile in `roofEvidence`, and checks the emitted 3D solid is a `prism` with matching profile (not a box approximation);
- checks instance links and world/local centers against emitted solids;
- checks ridge board face placement, ridge shift, rafter bearing on the board (phantom bearing detection), contact/bearing area thresholds, notch depth, blank fit, machining-step presence, stale plan (pitch/plan digest mismatch) and unsupported assembly;
- runs joint overlap / gap contracts on the emitted solids.

New checks exercised in tests and the in-app audit panel: `roof.profile-reconstruction`, `roof.joint-contract` (29 checks on a roof packet). Rejection matrix in `tests/round5.test.ts` (each mutation applied to a valid native packet):
`ROOF_PROFILE_MISMATCH` (square-end box replacement; wrong profile), `ROOF_SQUARE_END_REPLACED`, `ROOF_PITCH_MISMATCH`, reversed handedness, wrong long point/station, over-deep notch (`ROOF_NOTCH_TOO_DEEP`), phantom bearing (`ROOF_PHANTOM_BEARING`), shifted ridge (`ROOF_RIDGE_SHIFTED`), hidden clipping (`ROOF_PROFILE_MISMATCH`/clipping), insufficient blank (`ROOF_BLANK_INSUFFICIENT`), stale plan (`ROOF_STALE_PLAN`), omitted machining (`ROOF_MACHINING_MISSING`), insufficient ridge face/bearing (`ROOF_RIDGE_FACE_INSUFFICIENT`, `ROOF_BEARING_INSUFFICIENT`), assembly unsupported (`ROOF_ASSEMBLY_UNSUPPORTED`), missing roof evidence (`ROOF_JOINT_EVIDENCE_MISSING`). Valid controls pass: clean native packet 0 roof errors; translated/rotated placement control passes; frozen v1 control 0 errors / 0 warnings; Round 4 probe 20/20 rejected + baseline PASS unchanged (`docs/round-5/probe-r4-frozen.log`).

## 6. Geometry kernel decision (see `benchmark.md`)

Native TypeScript planar polygon clipping + extrusion (`polygon-clipping` 0.15.7 MIT) is the authoritative kernel. A bounded benchmark against `three-bvh-csg` 0.0.19 (MIT, devDependency only) on four fixtures showed both are exact in volume for these planar solids, but native is 4–90× faster (0.08–0.74 ms vs 0.7–49 ms) and the CSG meshes carried boundary/non-manifold edges (28–37 boundary edges on simple shapes; 1165 boundary and 40 non-manifold edges on the 4-hole plate), so CSG was not accepted as the fabrication geometry source. CSG remains an optional extension for genuinely non-planar solids, not used at runtime.

## 7. Verification actually run (final tree)

| Check | Result | Evidence |
|---|---|---|
| `npm run build` (`tsc -b` + Vite) | PASS (chunk-size warning only) | terminal |
| `npm test` | **97/97** across 8 files: engine 16, acceptance 8, v2 10, round2 17, round22 7, round3 12, round4 16, round5 11 | `transcripts/tests-and-build.txt` |
| `npm run acceptance` | **21/21** (export bundle 26 files now incl. 6 roof files) | `docs/evidence/acceptance-latest.md` |
| `smoke-round5.mjs` (fresh isolated data, port 8799) | **22/22** PASS, zero console/page errors | `transcripts/smoke-round5.txt`, screenshots `59`–`63` |
| Regression browser smokes on same build/data | `smoke-ui` 53/53, `smoke-round22` 41/41, `smoke-round3` 49/49, `smoke-round4` 26/26 | `docs/evidence/ui-smoke-*.json` |
| Read-only probe on frozen Round 3 v1 packet | baseline PASS 0 errors/0 warnings; **20/20 mutations REJECT** | `probe-r4-frozen.log` |
| Native audit across all 13 seeded projects | **0 errors** each; 72 warnings total (qualification OSB 16×3, ridge-face 3, guillotine 2, others existing) | `audit-all-seeded.log` |
| DPAPI credential storage test | round-trip true, raw file does not contain key, removal true; at rest 328-byte encrypted blob | `tests/round5.test.ts`, `transcripts/credentials-dpapi.txt` |
| External-agent CLI route (typed ops, isolated data) | 13 projects; pitch 4.5→5.5 creates rev 2, joint verified, max overlap 0 sq in | `transcripts/external-agent-cli.txt` |
| Evidence render | 18 camera-matched before/after/inspection PNGs + pitch sweep contact sheet, from actual analysis solid lists | `evidence/render-index.json`, `evidence/README.md` |

UI acceptance checks included: fresh seed 13 projects, build stamp visible (`label · commit · URL`), demo opens at 20.556° with `verified`, peeled preset active, viewport + panel non-overlapping, ridge section contains real profiles/cuts/dims/gaps, wall-seat + fabrication diagram + 3 ordered operations with bevel/miter separated, isolated views select actual solids, live preview during drag does not commit, release commits next revision, exact 6.25:12 accepted with angle 27.512°, preview flag clears, SVG/template endpoints 200 for current revision, in-app audit 0 errors with roof checks present, 1366×768 no horizontal overflow with pitch + ridge section visible together, export bundle includes roof evidence + drawings + templates and manifest reconstruction matches, zero console errors.

## 8. What Round 5 added beyond the roof (and honest scope)

- **Backend-only provider credential entry** (Windows DPAPI, current user; stored in ignored runtime `data/provider-credential.dpapi`; never returned to browser, workspace state, logs or exports; env vars still take precedence; removal supported). UI provider modal has password input + save/remove; chat messages show the provider/model/endpoint actually used. **No live provider key was available**, so live conversational AI is still unexercised; provider plumbing is tested with the local mock and the DPAPI round-trip test. On non-Windows the DPAPI path explicitly errors and env vars remain the only path.
- **Build provenance stamp**: env `BUILDWORKS_BUILD_LABEL` / `BUILDWORKS_COMMIT` exposed via `/api/health`, `/api/state` and topbar `[data-build-stamp]`; candidate shows label, commit and URL.
- **External-agent route** exercised through the CLI against isolated data (typed `setNodeParam` pitch edit; same store/engine/audit). This is not an LLM route; AGENT_INSTRUCTIONS documents it.
- **Preserved**: accepted shed rev 11, workshop rev 2 (and intermittently heated workshop), physical-wall rev 1/2, 12 migrated projects + new roof demo (13 total), inventory, journal, launchers, Round 4 smoke expectations. Old v2 manifests without roof evidence load with a warning; v1 manifests are unchanged.

## 9. Genuine unresolved items / limits

- **Roof scope**: only the `ridge-board` assembly with prismatic rafter profiles is verified. Ridge beam / direct rafter pair / beam-supported / truss assemblies are labelled unsupported, not modelled. Non-planar or compound cuts, curved roofs, hips/valleys/dormers, rafters crossing a ridge with a gap/ridge vent, snow/wind/seismic loads, lumber grade/span tables, collar ties, blocking, hurricane ties, birdsmouth code limits beyond the basic bearing/throat screen, and actual saw setup are not modelled. The 3D renderer draws profiles as prism solids; boolean CSG is not used.
- **Gable/soffit closure**: the square-cut roof sheathing underside stops 0.125 in from the ridge; the small wedge gap at the ridge is reported (`roof.ridge-gap`) and must be closed per actual ridge vent/closure detail.
- **Legacy sheds** (default same-size ridge) now carry the honest ridge-face warning; fixing them in the UI requires choosing a deeper ridge board or changing pitch/rafter size; no automatic member resizing was invented.
- **Round 5 brief items not implemented** (still open): original-assembly typed modelling toolkit / journey 2 actual modelled wing, insert, door pull-out, leveling feet; held-back third design request; manufacturer hardware motion and drill-access modelling; Round 4 two blocked-sheet cross-sheet resolution/fabrication blocking; window/deck/CMU/ICF/envelope continuation; 125%/phone/WCAG accessibility audit beyond existing phone workflow.
- **Data honesty**: no live retailer stock/price/rental feeds; no jurisdiction, code edition, site, soils, drainage, permit, engineering or construction-ready approval. Sample estimates remain labelled. No secret keys in source, logs, exports or responses.
- **Audit limits**: provides arithmetic/geometry reconciliation and tampering detection, not construction authorization. PDF/PNG server export, QR/barcode labels, offline PWA remain as in Round 4.

## 10. Exact commands to reproduce

```powershell
# from repo root on branch round-5
npm ci                      # or npm install (adds polygon-clipping; three-bvh-csg dev)
npm run build
npm test
npm run acceptance
npx tsx scripts/roof-geometry-benchmark.ts > docs/round-5/benchmark.json   # benchmark (stdout JSON)

# regenerate fixtures from a tree:
npx tsx scripts/build-roof-fixture.ts docs/round-5/fixtures/owner-fixture-r5-analysis.json
# Round 4 before fixture: copy the same script into a 687eb96 worktree at scripts/ and run with -r4 output path

# evidence render (needs local Chromium; set BUILDWORKS_CHROME if needed)
node scripts/render-roof-evidence.mjs

# isolated browser smoke on fresh data (never on live 8787)
$dir = "$env:TEMP\opencode\bw-r5-test"
Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path "$dir\data","$dir\exports" | Out-Null
$env:PORT='8799'; $env:BUILDWORKS_DATA_DIR="$dir\data"; $env:BUILDWORKS_EXPORTS_DIR="$dir\exports"
$env:BUILDWORKS_BUILD_LABEL='Round 5 candidate (isolated test 8799)'; $env:BUILDWORKS_COMMIT='r5-dev'
npx tsx src/server/index.ts
# in another terminal:
node scripts/smoke-round5.mjs http://127.0.0.1:8799
node scripts/smoke-ui.mjs http://127.0.0.1:8799
node scripts/smoke-round22.mjs http://127.0.0.1:8799
node scripts/smoke-round3.mjs http://127.0.0.1:8799
node scripts/smoke-round4.mjs http://127.0.0.1:8799

# read-only frozen probe (Round 4 probes against current audit)
node docs/round-5/tools/BuildWorks-R4-Probes.mjs docs/round-4/frozen-round3 src/audit/fabricationAudit.ts

# external-agent CLI route on isolated data
npx tsx src/cli/index.ts projects --json --data-dir "$env:TEMP\opencode\bw-r5-cli-agent"
npx tsx src/cli/index.ts apply <roofDemoId> --ops '[{"op":"setNodeParam","nodeId":"<node>","key":"pitch","value":5.5}]' --json --data-dir "$env:TEMP\opencode\bw-r5-cli-agent"
```

## 11. Checkpoint / resume notes

- Branch `round-5`, local only. Source is committed with the docs; **do not push/merge** without owner authorization.
- Running candidate: port **8788** from this repo root, data at ignored `data/round-5-candidate/buildworks.json` (isolated copy, migrated from live 12-project snapshot + roof demo), exports at `exports/round-5-candidate/`, env label `Round 5 candidate`, commit = `git rev-parse --short HEAD`, deep link `http://127.0.0.1:8788/?mode=roof&roof=peel-roof`, active project = `Gable roof joint — 8×8 shed, 4.5:12, 2×6 rafters on 2×8 ridge` rev 1. Original `data/buildworks.json` untouched (12 projects; active `Doorway floor buildup - what-if finishes` rev 2; accepted shed rev 11, workshop rev 2 and physical-wall rev 1/2 preserved).
- Round 4 comparison: branch `round-4` at `687eb96`; detached worktree `%TEMP%\opencode\bw-r4-baseline` with its own built `dist`; **not left running** (it was verified on port 8899 earlier, then stopped to avoid a second background server). Relaunch on demand:
  ```powershell
  $r4 = "$env:TEMP\opencode\bw-r4-baseline"
  # if missing: git worktree add $r4 687eb96; then in $r4: npm ci; npm run build
  $cmp = "$env:TEMP\opencode\bw-r4-compare"
  New-Item -ItemType Directory -Force -Path "$cmp\data","$cmp\exports" | Out-Null
  Copy-Item data\round-5-candidate\live-snapshot-before-r5.json "$cmp\data\buildworks.json"
  $env:PORT='8899'; $env:BUILDWORKS_DATA_DIR="$cmp\data"; $env:BUILDWORKS_EXPORTS_DIR="$cmp\exports"; $env:BUILDWORKS_ROOT=$r4
  Push-Location $r4; npx tsx src/server/index.ts; Pop-Location
  ```
  Original live data remains untouched.
- To resume: read `STATUS.md`, `REMAINING-WORK.md`; rerun `npm test` and `node scripts/smoke-round5.mjs http://127.0.0.1:8799` on fresh isolated data; inspect `docs/round-5/audit-all-seeded.log` and `docs/evidence/ui-smoke-round5.json`.
- If the candidate process is gone: start a fresh isolated copy or restart with the env vars above; launchers (`Start BuildWorks.cmd`) find the running candidate on 8788 (8787 is free) and reopen it.
- Always-visible indication: `scripts\indicator.ps1` is a WinForms status window + tray icon (taskbar button titled `BuildWorks is running - 127.0.0.1:<port>`) that exists only while the server answers `/api/health`; it shows URL, PID, uptime and offers Open BuildWorks / Hide to tray / Stop server & close. Closing the window stops the server. `start.ps1` launches/attaches it, `stop.ps1` removes it, and it auto-closes when the server exits. The running 8788 candidate has the indicator (registry `data\indicators\8788.pid`); the taskbar will always show it while the candidate runs.
