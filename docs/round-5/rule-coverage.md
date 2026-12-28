# Round 5 rule coverage — tested / partial / unsupported

Legend: **DONE** = implemented and exercised on the final tree; **PARTIAL** = useful slice shipped with explicit limits; **UNSUPPORTED** = labelled unsupported / not attempted.

## 1. Roof geometry from finished profiles

| Requirement | Status | Evidence / test |
|---|---|---|
| Explicit vertical ridge board assembly; other methods labelled unsupported | DONE | `roofGeometry.ts` `assemblySupported = assembly === 'ridge-board'`; `roof.assembly-unsupported` / `ROOF_ASSEMBLY_UNSUPPORTED`; test "flags … unsupported cases" |
| Rafters terminate on opposite board faces; ridge top flush with rafter tops at faces | DONE | `referenceRafterPair` (x = ±0.75), reference table 1/3/4.5/6/9/12; production sweep; ridge section SVG signs gap 0.000 |
| Plumb/seat/heel/tail profiles from coherent datums (ridge center, support line, wallTop, rafter-top plane) | DONE | `computeRoofModel`; `datums` in `Analysis.roof`; tests sweep pitches 0.5–12 and overhang/seat/tail variants |
| Birdsmouth derived only when selected, never automatic on unrelated parts | DONE | `rafterSeat = 'birdsmouth' | 'unnotched'`; `roofGeometry.ts` cut 2 only when birdsmouth; section/fab test |
| Insufficient ridge face / bearing / notch / blank detected | DONE | checks `roof.ridge-face-insufficient`, `roof.bearing-insufficient`, `roof.notch-too-deep`, `roof.blank-insufficient`; 2×4@3:12 0.108 in deficit; 2×6@12:12 2.278 in deficit |
| No roof overlap exemptions; finished shape drives 3D/outlines/clearances | DONE | four exemptions removed from `clearances.ts`; exact 2D polygon × Z overlap; all interface overlaps 0 sq in; old box rafter fails clearance test |
| Finished shape drives sections, drawings, cut list, OBJ export, manifest | DONE | `roofDrawings.ts`, `drawings.ts`, `sections.ts`, `reports.ts`, `fabricationManifest.ts`, `shed.ts` rafter part uses blank length and new ridge part |
| Side-wall sheathing trimmed to rafter underside; gable pentagon to roof underside; square-cut sheathing with ridge gap | DONE | `shed.ts` clipped polygons; owner before/after evidence; `roof.ridge-gap` info |
| Online polyhedral CSG for non-planar solids | UNSUPPORTED (not needed for planar members) | benchmark only; `three-bvh-csg` kept dev-only; documented limit |

## 2. Live pitch control and linked drawings

| Requirement | Status | Evidence / test |
|---|---|---|
| Exact rise per 12 + angle readout | DONE | `data-pitch-readout`; smoke asserts 4.5→20.556°, 5→22.62°, 6.25→27.512° |
| Live preview while dragging, no revision during drag | DONE | preview path only; smoke holds ArrowRight and asserts `data-roof-preview="1"`, readout 5:12, server revision unchanged |
| Commit revision on release, preserve selection/camera, blocked edit keeps last accepted | DONE | separate `commitPitchValue`; smoke asserts revision +1, pitch 5, verified, blank 65.342→66.479; typed-operation test undo/preview |
| Linked transverse ridge section + wall-seat detail | DONE | SVG routes and UI cards, smoke checks profiles/cuts/dims/gaps; wall-seat includes trimmed sheathing |
| 3D roof view: corrected joint, peeled view, inspect presets, highlights | DONE | `Round5Panels.tsx` + `Viewport3D.tsx`; smoke clicks presets; screenshots 59–63 |
| 1366×768 fit with pitch control + linked section visible, no horizontal overflow | DONE | smoke overflow 0, pitch bottom 659, ridge bottom 761; screenshot 63 |
| Pitch range | DONE for 0.5–12 (old 1–9 clamp removed) | `shed.ts`, `roofGeometry.ts` pitch-range check; UI slider bounds; unit tests |

## 3. Rafter fabrication

| Requirement | Status | Evidence / test |
|---|---|---|
| Purchased blank envelope, stock-local ordered cuts | DONE | `rafterFabrication.left/right`; blank envelope length; stock plan uses part length + trim/kerf |
| Long / short points, stations, kerf, miter vs blade bevel separated | DONE | cut list 3 operations; ridge plumb cut 20.56° miter / 0° bevel; fields `angleFromSquareDeg`, `angleFromGrainDeg`, `sawKerfIn` |
| Tools / field checks / caveats | DONE | per-operation tool, field check, caveats incl. no over-cut |
| Printable 1:1 template with 6 in calibration bar | DONE | `/roof/rafter-template`, export `rafter-template-{left,right}.html`; smoke checks calibration text |
| True printer hardware output verified physically | UNSUPPORTED | HTML instructs 100% scale + bar check; no physical print was made in this round |
| General compound/curved cuts, machine G-code | UNSUPPORTED | planar stock-local crosscuts/notch only |

## 4. Independent auditor

| Requirement | Status | Evidence / test |
|---|---|---|
| Independently reconstructs rafter profiles from blank + ordered cuts | DONE | `fabricationAudit.ts` replay + `xorAreaSqIn`; clean packet 0 roof errors |
| Catches square-end replacement, wrong pitch, reversed handedness, wrong long point, over-deep notch, phantom bearing, shifted ridge, hidden clipping, insufficient blank, stale plan, omitted machining | DONE | `tests/round5.test.ts` rejection matrix (each yields specific `ROOF_*` error) |
| Insufficient ridge face/bearing, unsupported assembly, missing roof evidence | DONE | `ROOF_RIDGE_FACE_INSUFFICIENT`, `ROOF_BEARING_INSUFFICIENT`, `ROOF_ASSEMBLY_UNSUPPORTED`, `ROOF_JOINT_EVIDENCE_MISSING` |
| Frozen v1 0/0 control retained; Round 4 probes/counterexamples retained | DONE | v1 control unit test; `docs/round-5/probe-r4-frozen.log` baseline PASS + 20/20 REJECT |
| Translated/rotated placement control passes | DONE | unit test |
| Audit of 13 seeded projects | DONE | `audit-all-seeded.log`: 0 errors each, 72 warnings total |
| Audit as construction approval | UNSUPPORTED (explicit NOT ESTABLISHED) | UI and report disclaimer |

## 5. Evidence and handback

| Requirement | Status | Evidence |
|---|---|---|
| Before/after visual evidence at owner-defect locations, defect/root-cause table | DONE | `docs/round-5/evidence/` 18 PNGs + render-index + owner webp copies; report §1 |
| Benchmark + decision | DONE | `benchmark.json`, `benchmark.md` |
| Numeric fixtures + reproducible generator | DONE | `fixtures.md`, `scripts/build-roof-fixture.ts`, hashes matched both trees |
| Audit results + sanitized transcripts | DONE | `transcripts/*.txt`, `audit-all-seeded.log`, `probe-r4-frozen.log` |
| Coverage, limits, resume notes | DONE | this file, report §9/§11, `STATUS.md`, `REMAINING-WORK.md` |
| Private review ZIP with sanitized evidence/source diff/commands | DONE | built locally after commit (ignored path `docs/round-5/BuildWorks-Round-5-review.zip`); see report/STATUS |
| Round 5 candidate running on distinct loopback port with isolated migrated copy, roof demo corrected + peeled + pitch + section visible | DONE | port 8788, isolated `data/round-5-candidate/`, seed rev 1 4.5:12 2×8 ridge, deep link `/?mode=roof&roof=peel-roof` |
| Round 4 comparison preserved and launchable (not left running) | DONE | branch `round-4` `687eb96`; detached worktree with Round 4 `dist` verified on port 8899 with 12-project snapshot copy, then stopped to avoid a second background server; relaunch commands in report §11; original live data untouched |
| Always-visible indication whenever a BuildWorks server is running | DONE | `scripts/indicator.ps1` WinForms status window + tray icon (URL/PID/uptime, Open, Hide to tray, Stop; X stops server; auto-closes when server exits); wired into `start.ps1` / `stop.ps1`; isolated test on 8803: start 3.1 s, existing-instance 1.4 s no duplicate, kill server -> indicator gone <7 s; `stop.ps1` cleans 8788 server + indicator; candidate indicator live |
| Hosted AI in-app key entry without cleartext persistence | DONE (DPAPI Windows path; env fallback) | credential test + transcript; non-Windows explicit error |
| Live hosted conversational AI response | UNSUPPORTED / unexercised — no provider key available | reported honestly in UI/CLI/docs |
| External-agent route exercised | DONE (typed-ops CLI route) | `transcripts/external-agent-cli.txt`; not an LLM route |

## 6. Round 5 brief continuation still open

- Original-assembly typed modelling toolkit / journey 2: actual modelled hinged wing, removable insert, door pull-out, leveling feet — **not implemented** (still placeholders/unknowns as Round 4).
- Held-back third design request — **not implemented**.
- Manufacturer hardware motion, hinge/slide kinematics, drill access and fastener schedules — **unsupported/unmodeled**.
- Round 4 two blocked sheets (workbench sheet 2, garage-workshop purchased sheet 2) cross-sheet resolution / fabrication blocking — **unchanged** (warning `CUT_SEQUENCE_NOT_GUILLOTINE` still reported).
- Window/deck/CMU/ICF/envelope continuation — **unchanged** from Round 4 (physical envelope screening only; window obligations review-required).
- Phone/touch/WCAG/125% zoom audit, server PNG/PDF, QR/barcode labels, offline PWA — **unchanged/not done**.
- Live retailer/rental stock and prices, code/jurisdiction/site/engineering — **unresolved**.
