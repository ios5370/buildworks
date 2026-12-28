# BuildWorks qualification report

Run date: 2026-12-27 (local Windows machine). Workspace: local Desktop checkout (machine-specific path omitted for publication). Environment: Node v26.13.1, npm 11.20.0, Git 2.56.1, Python 3.12.10, gh 2.106.0 available, Chromium 159 copy used for Playwright-core.

## Round 6 qualification update (2026-12-28) - supersedes counts below

Branch `round-6` (local worktree, not pushed), base `85258f6`. Final tree verification:
- `npm run build` PASS; `npm test` **114/114** across 10 files; `npm run acceptance` **21/21**; frozen v1 probe baseline PASS + **20/20 REJECT**.
- Patch check.mjs PASS (3,076 panel layouts + 12,292 rafter layouts); sweep.mjs 4,800 cases / 205 crossed, acceptedBad 0, max face error 1.42e-14, max blank error 5.0e-9.
- Roof tests: open-seam spans, options/readiness, double ridge plies/audit mutations, 2/2.5 placeholder no purchase, individual panels/identity/seams, installed contact tampering (gap/excess/ridge offset/partial Z/seat/rotation/remove middle/final), rotated placement control.
- Composed tests: typed validation rejections/cycles/placeholder; novel bench 0 errors/3 warnings and audit 0/0; drill access tool-dependent warning + install-order fix; intermediate door/drawer interference + door-first sequence; car obstacle blocks Tote 3; held-back rack arm 3 only change; cross-sheet reassignment for workbench & garage-workshop with audit PASS.
- Browser on candidate 8789: novel bench 0 console errors, audit 0/0; roof single verified/hold, deck options 5; built-up failed/hold two plies; 1366×768 pitch+ridge visible overflow 0; 125%-equiv and phone overflow 0; screenshots 64–69.
- Honest limits: manufacturer hardware values planning references only; no live hosted model; hardware kinematics/saw insert/folding wing/stability/second wing, window/deck/CMU/ICF, full accessibility/touch/print scale unresolved. `data/buildworks.json` untouched; Round 5 on 8788, Round 6 on 8789.

## Round 5 qualification update (2026-12-27/28) - supersedes counts below

Branch `round-5` (local only, not pushed), created from `687eb96`. Final verification on the delivered tree:

| Check | Result | Evidence |
|---|---|---|
| `npm run build` | PASS (tsc -b + Vite) | terminal |
| `npm test` (8 files) | **97/97** (engine 16, acceptance 8, v2 10, round2 17, round22 7, round3 12, round4 16, round5 11) | terminal / `tests/round5.test.ts` |
| `npm run acceptance` | **21/21**; bundle 26 files + ZIP (6 new roof files) | `docs/evidence/acceptance-latest.md/.json` |
| Read-only probe on frozen v1 packet | baseline PASS 0/0; **20/20 mutations rejected** | `docs/round-5/probe-r4-frozen.log` |
| Native audit all 13 seeded projects | 0 errors each; 72 warnings total (qualification evidence, ridge-face for legacy same-size ridges, 2 guillotine, others existing) | `docs/round-5/audit-all-seeded.log` |
| Browser smokes on fresh isolated data (port 8799) | `smoke-round5` **22/22**; `smoke-ui` **53/53**; `smoke-round22` **41/41**; `smoke-round3` **49/49**; `smoke-round4` **26/26**; zero console/page errors | `docs/evidence/ui-smoke-round5.json`, `docs/screenshots/59`–`63`, `docs/round-5/transcripts/` |
| Roof reference fixture (1/3/4.5/6/9/12:12) | All rows match to 6 decimals; mirror pair; board between rafters; overlap < 1e-6 | `tests/round5.test.ts`; `docs/round-5/fixtures.md` |
| Roof pitch sweep + cut replay | Profiles reconstruct from blank + ordered cuts (XOR < 1e-4 sq in); all roof interface overlaps 0 sq in; 12:12 2×6/2×8 warns honestly (ridge face short 0.528 in) | tests; `docs/round-5/evidence/pitch-sweep-contact-sheet.png` |
| Auditor tamper matrix | All listed mutations rejected with specific `ROOF_*` error; clean native + translated/rotated controls pass; v1 control PASS 0/0; old v2 without evidence warns | `tests/round5.test.ts` |
| Benchmark native vs three-bvh-csg | Native exact 0% error, 0.08–0.74 ms; CSG exact volume but 3–1165 boundary edges, 40 non-manifold (holes), 0.7–49 ms; native chosen | `docs/round-5/benchmark.json`, `benchmark.md` |
| Owner before/after evidence | 18 camera-matched PNGs rendered from actual Round 4 vs Round 5 analysis solids + owner screenshot copies; fixtures reproduced exactly (hashes match) | `docs/round-5/evidence/`, `render-index.json` |
| Provider credential storage (Windows DPAPI) | Round-trip true; raw/decoded file does not contain key; removal true; 328-byte encrypted blob | `tests/round5.test.ts`; `docs/round-5/transcripts/credentials-dpapi.txt` |
| External-agent CLI route (isolated data) | 13 projects; pitch 4.5→5.5 rev 2, joint verified, max overlap 0 sq in | `docs/round-5/transcripts/external-agent-cli.txt` |
| Live AI provider | **NOT RUN** (no key; DPAPI storage/mock plumbing only) | report §8/§9 |
| Candidate handback | 8788 only, isolated migrated copy 13 projects, roof demo rev 1 verified, peeled view + pitch + section visible; visible status-window/tray indicator on taskbar; original live data untouched | `STATUS.md`, report §11 |
| Round 4 comparison | `round-4` worktree built and verified on 8899 with matching Round 4 UI/backend + 12-project snapshot copy, then stopped/not left running (launchable on demand) | `STATUS.md`, report §11 |
| Always-visible server indicator | PASS: isolated start.ps1 8803 test ~3.1 s fresh / ~1.4 s existing (no duplicate indicator); killing server auto-closed indicator and cleaned registry; stop.ps1 stopped 8788 + indicator; indicator window visible in taskbar for live candidate | launcher test; `STATUS.md` |

Genuinely exercised in Round 5: reference fixture numeric table, production pitch sweep and cut-stock replay, prism clearances with exemptions removed, 2D polygon overlap, live pitch drag key-hold preview vs release commit (browser), exact 6.25:12 entry, linked SVG/template endpoints, in-app audit with roof checks, export bundle roof files + manifest roofEvidence, 1366×768 fit, auditor tamper matrix, owner before/after renders, DPAPI round-trip, external-agent typed-ops CLI. Simulated/labeled: no live provider call, no live prices/stock, roof checks are geometric screens rather than code/structural design. Untested/unsupported: non-ridge-board roof assemblies, compound/non-planar cuts, physical 1:1 printer calibration check, original-assembly toolkit/journey 2, held-back third request, manufacturer hardware motion, 2 blocked sheets, window/deck/CMU/ICF continuation, phone/WCAG/125% audit.

## Round 4 qualification update (2026-12-27/28) - supersedes counts below

Branch `round-4` (local only, not pushed). Final verification on the delivered tree:

| Check | Result | Evidence |
|---|---|---|
| `npm run build` | PASS | terminal |
| `npm test` (7 files) | **86/86** (engine 16, acceptance 8, v2 10, round2 17, round22 7, round3 12, round4 16) | terminal / `tests/round4.test.ts` |
| `npm run acceptance` | **21/21**; bundle 20 files + ZIP | `docs/evidence/acceptance-latest.md/.json` |
| Read-only probe on frozen v1 packet | baseline PASS 0/0; **20/20 mutations rejected** (8 former blind spots now specific errors) | `docs/round-4/probe-baseline-round3.log`, `probe-after-round4.log` |
| Native v2 audit all 12 seeded projects | 0 errors each; warnings: OSB span-rating evidence missing (shed/workshop/physical-wall 16 each), `CUT_SEQUENCE_NOT_GUILLOTINE` (workbench, garage-workshop 1 each) | audit-all run; CLI audit on example |
| Browser smokes clean isolated data | `smoke-round4` **26/26**; `smoke-ui` **53/53**; `smoke-round22` **41/41**; `smoke-round3` **49/49**; zero console errors | `docs/evidence/*`; screenshots `54`-`58` |
| Live migration/restore private copy + live restart | PASS; 12 projects; shed rev 11, workshop rev 2 preserved; active physical-wall demo rev 2 (rev 1 diagnosed snapshot preserved); live audit 0 errors/16 warnings; PID 80500 on 8787 | `docs/round-4/live-migration.log` |
| Live AI provider | **NOT RUN** (no key; mock local provider plumbing tests only) | `tests/round4.test.ts` |
| Offcut cross-project carry incl. restart | PASS | `tests/round4.test.ts` |
| Unseen Round 4 bench brief + held-back variation | Local parser path only (NOT live LLM); open unknowns preserved; brief 1 error `bay.tote-fit` at placeholder height, variation 46 in 0 errors | `docs/round-4/examples/bench-*.md` |

Genuinely exercised in Round 4: auditor legacy v1 + native v2 mutations, derived qualification (skid above-ground rejection, grade-dependent rafter, nonstructural control, OSB evidence placeholder), geometry physical envelope numeric variation (gap 1152→576→0 sq in; blocked weep; air gap; reverse/short lap; eave 34→46→48/closed; unaffected Wall B; intentional window obligations), in-app audit panel click→selection→unsupported preview refusal, guillotine pinwheel rejection/alternative + real seeded sheet replay + 2 blocked warnings, printable labels/tiled/phone pages, cross-project offcut consume-once + Store restart, mock provider tool loop/errors/timeout/round limit, unseen brief + variation, live backup/restore.

Simulated/labeled: provider mock (loopback HTTP), rolling-workbench fixture and placeholder uniform bay, sample catalog prices, physical-geometry wall rectangles in seeded example (synthetic), envelope screening values. Untested/unsupported: live model, live retailer/rental prices, real mismatched bins/insert/wing/door-hidden drawer/biggest-bin-with-car, code/site/sealed engineering, manufacturer hinge/slide kinematics, window/deck/CMU/ICF full engines, full WCAG/125%/touch drag. Large unexpected finding: real allocator produced interlocked non-guillotine sheets (5 auto-rearranged, 2 remain blocked/reported). Full details: `docs/round-4/report.md` and `rule-coverage.md`.

---

## Summary (Round 2.2 historical snapshot - kept for history)

| Evidence | Result | Artifact |
|---|---|---|
| `npm run build` (`tsc -b` + Vite) | **PASS** — production bundle built (`dist/web`) | – |
| `npm test` (Vitest, 5 files) | **PASS 58/58** — engine 16, acceptance/API 8, revision-2 10, round-2 17, round-2.2 7 | `docs/evidence/` terminal logs / `npm test` |
| `npm run acceptance` | **PASS 21/21** checks + 58/58 tests; example bundle 15 files + ZIP (includes `physical-journal.json`) | `docs/evidence/acceptance-latest.md/.json`, `docs/examples/shed-tennessee-accepted/` |
| `node scripts/smoke-ui.mjs` on clean seeded data | **PASS 53/53** browser checks, zero console/page errors | `docs/evidence/ui-smoke-run.log`, `ui-smoke-latest.json`, screenshots `docs/screenshots/04…26` |
| `node scripts/smoke-round22.mjs` on clean seeded data (after old smoke) | **PASS 41/41** browser checks, zero console/page errors | `docs/evidence/ui-smoke-round22.log/.json`, screenshots `docs/screenshots/27…35` |
| Launcher lifecycle | **PASS** — started from path containing spaces (junction), second launch reopened existing instance (1 server, no duplicate), stop/health-down (0 servers); desktop shortcut created | this report |
| Fresh paraphrase via CLI in isolated data dir | **PASS** — “Set length to 54, width to 20, and height to 22.” on a new planter → dims 54×20×22, rev 2, 0 errors, 14-file export | this report |
| Provider live call | **NOT RUN** — no API key present in environment (detected by presence only). Error/missing-key/disabled paths tested. | `tests/acceptance.test.ts` |

## Required proof items (v1 brief §9) mapping

1. **Linear fixture** — `tests/engine.test.ts` “fixture 1”: two 96 in rails + six 33 in crosspieces from two 96 and two 120 boards, kerf 1/8, trim 0 → exact rails use 96 boards with 100% yield/no extra cut; each 120 board yields three 33 in pieces with **20.625 in (20 5/8)** left; two 48 in pieces do not fit one exact 96 in board with positive kerf (second purchased), but do with zero kerf. Independent `auditPlan` passes; every cut unit placed once.
2. **Coverage/stack/slope/undersizing** — `tests/engine.test.ts` “fixture 2”: 92.625 + 3×1.5 = **97.125 in** triggers width shortfall 1.250 in vs 96-envelope coverage model and 0.125 in height shortfall within stated top allowance (message explicit); `slopeLength(96, 0.25)` = **98.9546 in**; OSB actual 47.875×95.875 coverage crossing/undersized filler rips flagged; crosscut vs rip classification tests; 23/32 vs 3/4 range test in `tests/v2.test.ts` verifies 7×0.75 − 7×0.71875 = **0.21875 (7/32 in)** and that 23/32 inventory is not used for 3/4 parts.
3. **Independent reconstruction/error injection** — acceptance test parses exported `cutlist.csv` (sum quantities = 91 = partsCount), `cut-map.csv` (every cut unit id placed exactly once, unique), `shopping.csv` (priced extended subtotal equals analysis subtotal within $0.01), project.json round trip. Engine tests inject negative inventory, invalid sheet dims, missing catalog slide, changed 3/4 plywood stock (more purchases/reallocation), duplicate node ids, malformed assembly, missing node, unknown parameter, negative load, bad budget, missing-price verified-identity item. All caught; atomic operations leave original untouched.
4. **Planter, storage box/deck box, shed** — planter & deck box acceptance tests and UI; default shed search yields 61 evaluated, 10 feasible, best 8×8 framed with 10 field-cut sheet parts / 0 rips / 8 intact sheets; complete 14-file traced package in `docs/examples/shed-tennessee-accepted/`; hard-zero failure preserved then explicitly relaxed and recorded; TN local jurisdiction unresolved.
5. **Follow-up prompts + agent interface + persistence** — acceptance test and UI smoke run the two required follow-ups (8×10 no-rip specific failure, diff-only; ban-every-sheet-cut → INFEASIBLE + quantified relaxation; accept → feasible), undo/redo, save/reopen, restart persistence; same operations through CLI (`chat`, `validate` exit 1, `apply`, `export`, `undo`). Store recovery from corrupt file & stale-base revision conflict tested in `tests/v2.test.ts`.
6. **UI inspection actions & failure handling** — UI smoke clicks a board (selection inspector with dimensions/weight/source stock sibling cuts/install step), moves horizontal cutaway to 24 in, toggles isolate-same-layer, advances assembly step, traces purchase → supplied parts, marks package owned, renders stock plan, exports bundle, opens print drawings, freezes shopping revision, opens portable checklist, reconciles ticks JSON. Missing key/network provider error paths tested; key never exposed. **Live AI not tested.**
7. **Launcher/lifecycle** — `BuildWorks.cmd`/`Start BuildWorks.cmd` launch the PowerShell start script (ASCII-only after fixing a PowerShell 5.1 parse failure from a UTF-8 em dash). Verified start from a path containing spaces via junction, second launch reused existing instance (1 server process, health up), stop removed server (health down, 0 BuildWorks server processes). Note: `cmd /c "Start BuildWorks.cmd"` is unreliable because `start` is a cmd builtin; use double-click, `BuildWorks.cmd`, or the Desktop shortcut. Final instance left running on `http://127.0.0.1:8787` with the accepted shed revision and shopping checklist accessible (final smoke state: active shed rev 11, 12 chat messages, 1 library assembly, 8 seeded projects starting point).

## Revision-2 journey evidence (new)

- **Garage rolling workbench (`tests/v2.test.ts`, UI smoke 22–24):** exact prompt → fixture project/revision; W 92.5, D 26, H 36, layout TD, replaceable hardboard top, clamp overhang 1.5, 4.5 in owned casters, 3×2 tote bay. Tote bay error: available clear `74.500 W × 25.375 H × 23.750 D`, required `74.500 × 31.250 × 18.5` → shortfall 5.875 in height; totes not shrunk. Owned caster/leave-height phrase keeps H=36 and lists blocker. Height 43 → 0 errors, 6 tote pull-out motions (18 in deep + 3 in grip), drawer 1, tote-fit pass with 32.375 H, clamp pass, transport pass (26 D × 43 H through 36×80). Drawer-end move TD→DT. Duplicate+flip yields 2 nodes, distinct ids, rotY 90° vs 270°, independent params; “set the left one height to 42” changes only left copy (42 vs 43); 12 tote motions, 4 top layers. Clean two-copy placement in 300×240 garage: 0 errors, 6 drawers, 2 page node summaries. Remaining warnings at 43 in: ergonomic height 0.6 in above general range (preference, surfaced), worktop deflection warning at L/340 (240 lb passes L/300; 300 lb would fail L/300 at this span — documented), missing table saw for workbench case sheet rips, missing product link for owned-caster fixture (shopping completeness honest).
- **Shed store straight cuts (`tests/v2.test.ts`, UI smoke 25):** 8×10 no-rip = 2 rip parts (24×95.875 side-wall sheathing), 1 error; with allowSupplierCuts/max 2 → 0 errors, 2 rip parts explicitly outsourced, supplier-panel-cut line 2 × $5 = $10, field sheet-cut parts 14, checkout $1,430.83 at UI state (engine test $1,501.53 without tick/step state differences — totals depend on inventory state at that revision); 8×10 framed candidate feasible, 8×8 remains top ranked; “No store cuts” restores 1 error and removes fee line; best 8×8 restored 0 errors.
- **Portable/freeze/reconcile (tests + UI):** frozen snapshot r10 HTML+JSON with fingerprint `bw1-491273a4`; portable HTML self-contained with offline ticks; reconciling ticks created revision 11 with owned+packed persisted, totals unchanged.
- **No-silent-AI / offline:** no API key in environment; local parser labels itself; provider status has no key value; network-failing localhost provider test returns explicit error and no local fallback, unchanged revision.

## What was genuinely exercised vs simulated/untested

- Exercised: all TypeScript unit/integration tests; Express API on loopback; real browser UI via Chromium; CLI with isolated data dirs; filesystem exports/ZIP; Windows batch/PowerShell launcher; corrupt-file backup recovery; revision conflict; PDF print page HTML.
- Simulated/labeled: garage room/car/obstruction/totes/casters fixture, supplier $5/cut service, sample catalog prices, seed stock inventory, TN scenario bounds/loads.
- Untested/unsupported: live paid AI model round-trip (no key); live retailer stock/pricing; single-slope roof, decks, ICF, houses, native SKP, certified guillotine sequencing, offcut auto-return, physical event journal/cut-short reallocation, what-if preview/cancel, automatic sheet thickness propagation, field-measured vs plan reconciliation, as-built consumption.

## Suitability statement

- **Viewing / interactive inspection:** suitable (3D, plan, drawings, board/purchase trace, cutaways, issue focus).
- **Shopping:** draft packet suitable for planning and a store trip after confirming prices/stock and accepting flagged unknowns/estimates; not a live stock guarantee.
- **Engineering review:** draft only for a qualified reviewer. Implemented planning checks and assumptions are listed; no sealed engineering; wind/seismic/uplift/connections/site loads not done.
- **Construction:** not approved / not construction-ready. Local jurisdiction, site conditions, exterior envelope details, final products and (where required) professional review must be completed first.


---

## Round 2 / 2.2 addendum qualification (2026-12-27)

**Scope delivered:** connection library (LUS26Z nail and SD screw schedules; source/retail identity/limits; demand vs allowable; strict substitution/coating/mix failure; connection card/SVG; package rounding + stock-once accounting), floor/finish buildup (1.625→1.875 in, +0.125 single-layer, 1/16 fixed-door interference, lock conflicts, boundary/trim/thinner/unlock alternatives, exterior framing datum, unresolved moisture suitability, report/print section/shopping propagation), physical journal (append-only, duplicate import idempotent, correction entries, offcut single-use, cut-short recovery stock→offcut→minimum purchase, design-undo independence, restart/export), clone preview/commit/discard/stale conflict, generated alternatives with unknown-price exclusion, revision Q&A, exact 3D SAT + pair-specific contacts + internal clash detection (including fixed enclosure tray bug), solid section caps in 3D and print with voids open, explicit shed fastener takeoff + stock-covered CSV rows, shed sheathing material override propagation, populated drag/drop palette with human figures/reference roles, bidirectional BOM/fabrication/assembly view with timeline/exploded slider, interactive mechanism pose/collision player.

**Actual test/evidence counts:**
- `npm test`: **58/58** (`tests/engine.test.ts` 16, `tests/acceptance.test.ts` 8, `tests/v2.test.ts` 10, `tests/round2.test.ts` 17, `tests/round22.test.ts` 7).
- `npm run acceptance`: **21/21** checks.
- Browser: `smoke-ui.mjs` **53/53**; `smoke-round22.mjs` **41/41** on clean seeded data. Zero console/page errors. Screenshots 27–35.
- New evidence artifacts: `docs/round-2/report.md`, `source-register.md`, `rule-coverage.md`, `fixtures.md`, `export-manifest.md`; `docs/evidence/ui-smoke-round22.json`.
- Build: passes (`tsc -b` + Vite; chunk-size warning only).

**Defects detected in the old version and repaired/detected now:**
1. Internal solid overlaps were never checked because same-component pairs were skipped; the enclosure equipment tray in fact penetrated the back panel by 0.25 in. The generator was fixed (tray centered in clear interior depth) and a seeded copy of the old defect is caught by `space.internal-solid-clash`.
2. Casters were broadly excluded from module/existing/zone checks; they are now checked like other solids and a caster obstruction test fails as expected.
3. Static clipping planes had no section caps; caps are now filled with cut boundaries, coincident faces skipped and declared voids open, in 3D and print.
4. `shopping.csv` omitted fasteners/decking and looked like only one skid; explicit takeoff, stock-covered rows and sourcing ledger now reconcile them (3 skids = 2 stock + 1 buy; 2 deck panels from stock).
5. Hidden sheathing constant replaced by typed spec + override path; wrong-thickness inventory is not silently used.

**Unresolved/unsupported after this campaign (full list in `REMAINING-WORK.md` and `docs/round-2/rule-coverage.md`):** live paid AI round trip (no key), live retailer stock/pricing, jurisdiction/site load inputs, manufacturer-specific Blum/TANDEM/side-mount hinge/slide kinematics and drilling sheets, tool-body access, window framing/flashing engine, deck DCA6 engine, CMU/ICF takeoff, plan/kit import, provisional drag ghost/snap/align, full mobile workspace, certified guillotine sequence/auto offcut inventory, oblique 3D section planes. CMU palette presets are reference objects only — not a structural or takeoff engine.

**Suitability after addendum:** Viewing/inspection suitable (3D, plan/elevations, caps, click-to-trace, BOM view, mechanism poses with scope labels). Shopping suitable as a DRAFT packet after price/stock/unknown confirmation; connection prices are observed listing snapshots, not checkout quotes. Engineering review draft only within stated scopes; no sealed engineering, wind/seismic/uplift/connection design for a whole building, or product-specific hardware verification. Construction: not approved/not construction-ready.


---

## Round 3 addendum qualification (2026-12-27)

**Scope delivered (tested/partial matrix in `docs/round-3/rule-coverage.md`):** fine black outlines on every modeled solid + darker 2D/section/BOM strokes; pre-optimization stock compatibility gate with explicit resaw; corrected inventory copy consumption/quantities and no phantom bins; shed skid sourcing (0 stock/3 buy vs old misallocated 2/1), rafter arithmetic 56 provisional nails, door trim/drawer bottom/deck-box battens geometry and orphan hardware fixes; manifests in every export and separately runnable CLI auditor (`scripts/audit-fabrication.ts`) with tamper matrix; individual unit↔solid traceability (P017-1/P017-2 separate layers and reverse-select zoom); master true-scale Floor Layout (one SVG + SVG/PNG/PDF downloads, staging check, search/filter/minimap/3D split, stock/piece selection); visual-only layer tree (system/assembly/material/location, tri-state, opacity/isolate/lock/zoom/named views/shortcuts); water/thermals/containment engine (layer stacks, parallel-path U/R, dew-point/drying screening, seeded defects and repairs, physical removal vs hiding, continuous insulation preview, planter mode comparison and clog/leak/deck-box blocks); task-mode UI, collapsible chrome, in-flow toast, computed buildup detail default, phone overlay nav; resolved seeded workshop example.

**Actual counts (final tree):**
- `npm test`: **70/70** across 6 files (`tests/round3.test.ts` 12 tests).
- `npm run acceptance`: **21/21**; bundle 17 files + ZIP.
- Browser on clean isolated data: `smoke-ui.mjs` **53/53**, `smoke-round22.mjs` **41/41**, `smoke-round3.mjs` **49/49**; zero console/page errors.
- Independent audit CLI: all 11 seeded projects PASS; live resolved workshop packet PASS (91 demand units, 91 cuts, 82 stock copies: 13 shop-stock + 69 purchased, 22 hardware lines, 66 purchased packs, 0 errors, 0 warnings).
- Live migration: 10 → 11 projects, shed rev 11 preserved, one example added once; private-copy restore verified; live active workshop rev 2.

**Defects found and fixed beyond the starting findings:** sheet copy blocked after first placement, per-cut inventory quantity decrement, unused preallocated bins billed/in BOM, incompatible purchase-bin reuse and unchecked first purchase, workbench drawer bottom mismatch, deck-box lid batten geometry, orphan hardware in planter/deckbox/shelving/workbench/shed/extra items, and all of these were caught/reconciled by the auditor.

**Suitability after Round 3:** viewing/inspection and draft shopping remain suitable with pricing/stock/unknown confirmations. Engineering review remains draft only within stated screening scopes; water/thermal results are not simulations, rated assemblies or sealed engineering. Construction remains not approved. Manufacturer hardware/tool access, window framing/flashing, deck DCA 6, CMU/ICF walls, in-app audit navigation/corrected revision, executable guillotine cut sequence/auto remnant inventory, live provider and live retail stock remain unresolved/unsupported as listed in `REMAINING-WORK.md`.


## Windows Round 7 qualification update (2026-12-28) - supersedes counts below

- Branch `round-7` worktree from Windows Round 6 `1f8cf85`; supplied round7-source.diff applied once, content-identical to supplied cloud source after line-ending normalization. No push/merge.
- Fresh Windows `npm ci` PASS; `npm run build` PASS; `npm test` **174/174** across 24 files; `npm run acceptance` **21/21**; CLI piped JSON exit 0.
- Browser suites fresh isolated: **53/53** broad UI, **41/41** R2.2, **49/49** R3, **26/26** R4, **22/22** R5 (191/191, zero console/page errors). Failures before corrections preserved: broad 51/2 (8x8 revision sampling + stale freeze wording oracle; product durable rev10 8x8 0 errors and truthful held-draft artifacts verified), R5 21/22 (real 1366x768 ridge card 6px overflow fixed with CSS tightening).
- Repeated startup: fresh seed 13 projects stable across restarts after seed migration flags fix (was 13->16); isolated port 8793 teardown frees listener, second run same 13 projects/active/data file.
- Journeys: real external-agent HTTP + key-free conversation PASS; provider hasKey=false -> live provider HOLD; bench rev8 0 errors/19 warnings audit 0/0; under-stair rev5 0 errors/3 warnings; restore proof identities/quantities match.
- Browser walk: window/deck/CMU/ICF examples edited+rendered with explicit holds; ridge/seam Compare geometry preview 143.875 in/2×8/aligned seams noncommitting (rev unchanged); actual CDP page zoom 1.25 verified overflow 0; equivalent 1093x614 overflow 0; phone 390x844 touch overflow 0; keyboard tab order works; accessible-name heuristic 142/142 controls named (not full WCAG).
- Holds: live hosted provider, manufacturer load/mounting/kinematics/printing calibration/real devices/full accessibility, full launcher e2e due preserved 8788/8789 discovery. Candidate on 8790 (twin-wing bench active) isolated data/exports; original live data untouched. Full report: `docs/round-7/qualification/WINDOWS-QUALIFICATION.md`.


## Windows Round 8 qualification update (2026-12-28) - supersedes counts below

- Branch `round-8` worktree from actual Windows Round 7 `f8c23fc`; supplied incremental R8 patch matched manifest (patch SHA-256 `eef4d7bb…`, 54/54 candidate files match). Applied once with `--exclude=scripts/smoke-ui.mjs`; only that file conflicted with R7 stronger assertions and was reconciled retaining R7 checks plus R8 ray-hit/real-offline-tick changes. R7 roof CSS untouched; R7 seed migration flags preserved.
- Fresh Windows `npm ci` PASS; `npm run build` PASS; `npm test` **244/244** across 30 files (new invalid inventory/provider HTTP 500→400 regression); `npm run acceptance` **21/21**; CLI piped JSON exit 0.
- Browser suites fresh isolated: **55/55** broad UI, **41/41** R2.2, **49/49** R3, **26/26** R4, **22/22** R5, **27/27** guided R8 = **220/220**, zero final console/page errors. Initial/final logs and `guide-evidence/` preserved under `docs/round-8/qualification/windows/`.
- Windows qualification scripts: server **43/43**, browser **30/30**. Real checks: corrupted primary/backup exact bytes + fail-closed future schema; read-only EPERM rollback; dead-owner/uncertain server & writer locks; second real server process refused; 13→13 repeated startup; lost-reply requestId duplicate/409 reuse across restart; complete frozen shopping pairs + targeted ENOSPC partial-write test; one-time inventory deduction; cross-project single-copy stock/offcut; export/ZIP/independent audit/Explorer open-folder; real Windows DPAPI synthetic credential encryption, origin binding, re-entry, folder move, legacy migration, deletion and zero leakage; malicious/oversize/redirect/timeout provider safety; offline HTML ticks persist across browser close/reopen, duplicate/stale reconcile, failed storage warnings; held rafter template truthfully withholds calibration, cut-label 96px/in calibration + real Chromium PDFs (labels 6p Letter 612×792, drawings 17p landscape 792×612).
- Journeys: bench rev8 0 errors/26 warnings/26 passes/9 infos, API audit 0/0, independent CLI audit 0/0 (31 cuts, 6 shop-stock+1 purchased copies, 8 purchase lines, 9 hardware); under-stair rev5 0/5/6/3, independent CLI audit reports 2 SPATIAL_DISCONNECTED for loose small bin/parked access panel (retained as physical-support hold, not suppressed).
- Holds: live hosted provider (no key), under-stair loose-item packet hold, manufacturer/load/site/code/weather/shop/physical, actual OS 125%/printer ruler/screen reader/touch hardware/power-loss/cross-user DPAPI, full launcher e2e. Candidate on 8791 (twin-wing bench active), isolated `data/round-8-candidate` / `exports/round-8-candidate`; original live data and 8788/8789/8790 preserved. Full report: `docs/round-8/qualification/WINDOWS-QUALIFICATION.md`.
