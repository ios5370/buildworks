# BuildWorks Round 7 — Windows integration and qualification report

Date: 2026-12-28 (local Windows, Node v26.13.1, npm 11.20.0). Worktree `C:\Users\Owner\Desktop\BuildWorks-Round-7`, branch **`round-7`**, based on actual Windows Round 6 HEAD **`1f8cf85`** (descendant of Round 5 `85258f6` / required `56e4f2e`). The cloud final `19eb4526…` is a synthetic-baseline commit and is not an ancestor; it was not fetched. `round7-source.diff` applied once with `git apply --check` 0 / `git apply` 0 to a clean `round-7` worktree created from `1f8cf85`; after apply, all project files were content-identical to the supplied `source/` tree after LF/CRLF normalization (28 added files differed only in line endings; 0 normalized content differences). The supplied `docs/round-7` evidence/examples were copied in.

## 1. Local identity / ancestry / status

- Branch: `round-7` (local only, not pushed or merged); base commit `1f8cf85` (Round 6 Windows candidate HEAD).
- Final local commit: recorded in `STATUS.md`/commit message and `docs/round-7/qualification/windows/final-commit.txt` (generated after commit).
- Original live data `C:\Users\Owner\Desktop\BuildWorks\data\buildworks.json` untouched (12 projects, mtime 12/27 19:48). Prior candidates untouched: Round 5 on **8788** (PID 72812 + indicator), Round 6 on **8789** (PID 72852 + indicator).
- Round 7 candidate: **http://127.0.0.1:8790**, label `Round 7 candidate`, commit = round-7 HEAD (stamped in served UI and `/api/health`), isolated data `C:\Users\Owner\Desktop\BuildWorks\data\round-7-candidate\buildworks.json`, exports `C:\Users\Owner\Desktop\BuildWorks\exports\round-7-candidate\`. Active project: **R7 rolling bench — two fold-down wings — planning hold** (rev 8: 0 errors, 19 warnings, 6 passes, 8 infos; independent packet audit 0 errors / 0 warnings).

## 2. Fresh install, build, tests and acceptance on Windows

- Fresh `npm ci --prefer-offline --no-audit --no-fund`: exit 0, 151 packages in ~10 s (only npm install-scripts warning for esbuild postinstall; same lockfile content).
- `npm run build`: exit 0, ~2.3 s (Vite build 0.7 s; chunk-size warning only).
- `npm test`: **174/174** passed, 24 files, ~29.8 s (per-file counts in `windows/final-verification.txt`).
- `npm run acceptance`: **21/21**, ~67.7 s (isolated env data/exports); CLI piped JSON complete and exit 0 (`projects --json` piped through PowerShell ConvertFrom-Json parsed full object, exit 0).
- CLI piped JSON repair verified: `npx tsx src/cli/index.ts projects --json` piped produced complete parseable JSON and exit 0; `node --import tsx ...` likewise.

## 3. Five browser suites on fresh isolated data (Windows Chromium)

Each suite ran on its own fresh isolated dataset and server; first run evidence preserved before fixes.

| Suite | Final Windows result | Time | Notes |
|---|---|---|---|
| `smoke-ui.mjs` (broad) | **53/53** | ~118 s | Cloud had 50/53; see defect ledger below. Original failing run preserved at `windows/smoke-ui-before-fix.txt` (51/2 on Windows). |
| `smoke-round22.mjs` | **41/41** | 46.5 s | fresh isolated 8792 |
| `smoke-round3.mjs` | **49/49** | 89.7 s | fresh isolated 8792 |
| `smoke-round4.mjs` | **26/26** | 19.5 s | fresh isolated 8792 |
| `smoke-round5.mjs` | **22/22** | 23.1 s | fresh isolated 8792; first Windows run 21/22 exposed real 1366×768 6px clipping, fixed; failing log preserved `windows/smoke-round5-before-css-fix.txt`. |

Total browser checks: **53 + 41 + 49 + 26 + 22 = 191 passed, 0 failed**; zero page/console errors in final runs. Logs in `docs/round-7/qualification/windows/`.

## 4. Defects / corrections ledger (verified on Windows)

| ID | Defect reproduced | Evidence before | Correction | Final evidence |
|---|---|---|---|---|
| D1 | Broad UI: second 8×8 "Apply this candidate" status sampled old 8×10 revision (cloud residual; Windows reproduced 51/2 with restore failure) | `smoke-ui-before-fix.txt`; durable data showed rev10 8×8 0 errors while UI pill lagged at sample time | No product logic change needed for commit itself; corrected test oracle to wait for actual durable revision increase + matching analysis + zero-error status pill before asserting (not weakening; asserts 96×96, rev advanced, analysis errors 0). | `smoke-ui-final.txt` PASS 53/53 |
| D2 | Broad UI: freeze assertion used stale phrase "Frozen shopping revision" | `smoke-ui-before-fix.txt`: product returned "Frozen shopping draft (release held) r10 … not an approved order" | Product wording intentional/honest; corrected assertion to require truthful held-draft text, matching frozen revision, existing HTML+JSON artifacts, state `draft-held`, `canReleaseShopping=false`, `canReleaseFabrication=false`, and filename binding `-r{rev}-`. | `smoke-ui-final.txt` PASS 53/53; `journey-windows/bench-frozen-shopping.json`; API invariants freezeDraft PASS |
| D3 | Windows-only 1366×768 roof view: linked ridge section bottom 774px (>768) after R7 header/readiness additions | `smoke-round5-before-css-fix.txt`: overflow 0 but ridge bottom 774, pitch bottom 697 | Tightened ≤1400px roof CSS: ridge SVG max-height 148→122px, compact card head gap; no content removed. | `smoke-round5-final.txt` PASS; screenshot `docs/screenshots/63-r5-roof-joint-1366x768.png` |
| D4 | Repeated startup on fresh workspace changed project count 13 → 16: R7 seed intentionally had 13 projects/flags but migration still added Round 6 examples on second load | `startup-teardown.json` first run (13 vs 16) | Seed now records all migration flags for the intentionally omitted Round 6 saved examples, so a fresh R7 workspace stays 13 projects across restarts; older workspaces with older flags still receive the examples once (preserved). | `startup-teardown.json` final: 13→13, port free, persistence true; 174/174 tests, acceptance 21/21 |
| D5 | 3D shed selection after tab switch (cloud residual assertion) | Passed on Windows first run; check was a fixed short click without explicit solid text verification | Strengthened check: wait for layout settle, click actual canvas point, require selection panel text identifying shed member/solid; also direct probe result from cloud preserved under supplied verification. | `smoke-ui-final.txt` PASS; screenshot `16-shed-selected-board.png` |

Observations (not changed): stale-revision operations/preview commit errors are refused (HTTP 500 with explicit stale/conflict message) while stale freeze fingerprint returns 409; all are non-committing and reported in `api-invariants.json`. CORS/bad Origin mutations return 403; traversal path rejected. Full launcher `scripts/start.ps1` end-to-end not executed because discovery range 8787–8805 would reopen the preserved 8788/8789 instances; all `.ps1` parse with 0 errors under Windows PowerShell 5.1 and are ASCII-only; direct server start/stop/repeat on isolated 8793 passed (`launcher-validation.txt`, `startup-teardown.json`).

## 5. External-agent journeys and provider mode on Windows

`node --import tsx scripts/round7-journeys.ts` with explicit isolated data/exports and Chromium succeeded (exit 0, 15.5 s), evidence `docs/round-7/evidence/journey-windows/` (26 files + screenshots 01-03, viewport captures, HTTP transcript, audit, preview/diff, export/download results, restore proof).

- Provider status: `hasKey:false`, no API key in environment; no hosted model call was made — **HOLD / not exercised**; real provider mode is key-free local parser + actual external-agent HTTP operations. No secret exposed, no user design sent.
- Bench: revived via real HTTP preview/commit/update sequence to **rev 8**, 0 errors / 19 warnings / 6 passes / 8 infos; independent audit 0 errors / 0 warnings (31 demands, 7 stock copies, 9 hardware lines, 46 steps in packet). Synthetic thickness change 0.75→0.472 previewed, discarded/reopened, committed with undo/redo.
- Under-stair: rev 5, 0 errors / 3 warnings / 4 passes / 2 infos; real obstruction, keep-out, removable panel/door/bin motion; collision repaired; dependent shelf width change affected only `n_f31f58ae:cmp-part-mid-shelf` (diff evidence).
- Reopen/restore: journey `restore-proof.json` + Windows `restore-proof.json` (17 captured projects, 33 revisions; 17/17 common identities match restored backup in separate temp dir; bench/stairs quantities identical rev8/rev5, same counts/parts/solids/purchases/grand totals; deterministic migration adds same 3 examples both sides; active same in backing file).
- Hardware/access scope: R7 typed hardware identity/handedness/quantity rules, separate bit/chuck/body/battery/hand/withdrawal screens, install-order preview; manufacturer documents listed in source registers; **no manufacturer load/structural/code release**, no saw-conversion authorization, no physical tests.

## 6. Real browser walkthrough / UI qualification on Windows

- **Novel examples created/edited via API + render in real Chromium 1366×768** (`browser-examples.json`, screenshots 70–74):
  - Rear window (`andersen-100-sh-2030`): rev 2, 2 errors / 15 warnings, window issues `shed.window-product-install`, `shed.window-panel-seams`, `shed.window-support`; real window king/jack framing parts present; UI shows 2 errors, 15 warnings, 9 pass, 1 unpriced.
  - Deck (`deck.framed`): freestanding→attached edit rev 2; parts/solids 38→33, 0 errors / 10 warnings both; connector/site/access/gravity hold issues present; UI 0 errors, 10 warnings, 4 unpriced.
  - CMU (`masonry.cmu`): courses 12→10 rev 2; 92 solids, 2 errors / 2 warnings (`masonry.opening-support`, `masonry.engineering-hold`); UI shows holds.
  - ICF (`masonry.icf`): courses 6→5 rev 2; 105 solids; `icf.engineering-hold`, `icf.opening-support` errors; UI shows holds.
  - Ridge/seam alternative on the default 3:12 shed (`ridge-seam-alternatives.json`): 5 deck options, **Compare geometry** opens preview with 143.875 in depth / 2×8 ridge / aligned seams, `data-roof-preview=1`, revision stays 1 after discard (non-committing). Screenshot `74-r7-roof-compare-preview.png`. Full-size roof template remains held for unresolved geometry.
- **Actual browser page zoom** via Chromium CDP `Emulation.setPageScaleFactor(1.25)`: observed visualViewport scale **1.25**, visual width 1092.8px, horizontal overflow 0 (`zoomAttempt.verified=true`), screenshot `75`. Equivalent static viewport 1093×614 also overflow 0 (`76`). Physical print calibration still not tested.
- **Keyboard**: 10 successive Tab presses move focus through real buttons/project items with visible focus ring; no traps observed (`keyboardTabOrder`, screenshot not needed).
- **Accessible-name heuristic**: 142 interactive controls checked, 0 missing aria-label/label/title/text names (`accessibleNames`); this is a heuristic, not a full screen-reader/WCAG audit.
- **Touch/phone**: 390×844 touch context, overflow 0, header right ≤390, tapping a project works, zero page errors (`phoneTouch`, screenshot `77`).
- **Tabs/artefacts**: journeys exercised preview, commit, cancel, undo/redo, export/download, frozen shopping draft, independent audit, shopping ticks; browser suites exercised Validation, BOM, Cut list, Purchases, Stock, Assembly, Operate, Audit, Shed solver, Layers, Floor Layout, Compare, Revisions, Exports/print.
- **New-user / experienced-user review**: error/warning pills separate and readable; holds shown as red/warn messages with recovery/preview options; preview banner clearly non-committing; build/project identity visible; remaining recovery friction: stale revision API returns 500 rather than 409 in some routes (message clear, UI toast shows it) — listed as owner decision, not blocking qualification.

## 7. Holds / unresolved (no fake passes)

- Live hosted provider: **HOLD** (no key; no synthetic/live call made); key-free local parser + external-agent HTTP exercised.
- Manufacturer ratings, mounting holes/drilling, latch/wing load, stability/turning/braking, saw mounting/conversion, local code/site/loads, deck/masonry reinforcement and pour design, weather detailing/flashing/WRB, actual stock/price: **HOLD** (planning/screening only; conservative uncertainty retained).
- Physical printing/calibration, actual physical store/short/damaged sheet/reuse, full screen-reader/WCAG/touch/real-device verification, Windows launcher end-to-end (blocked by preserving prior instances): **HOLD / PARTIAL** as documented above.
- Zero packet/model errors = bounded reconciliation only; the twin-wing bench remains 0 errors / 19 warnings, `canConstruct:false`, readiness planning hold. Not construction approval.

## 8. Evidence index (Windows qualification)

- `docs/round-7/qualification/windows/final-verification.txt` — timings, build/test/acceptance.
- `windows/smoke-ui-final.txt`, `smoke-ui-before-fix.txt`, `smoke-round22-final.txt`, `smoke-round3-final.txt`, `smoke-round4-final.txt`, `smoke-round5-final.txt`, `smoke-round5-before-css-fix.txt`.
- `windows/api-invariants.json`, `windows/restore-proof.json`, `windows/startup-teardown.json`, `windows/launcher-validation.txt`, `windows/ridge-seam-alternatives.json`, `windows/browser-examples.json`, `windows/browser-examples.mjs`.
- `windows/screenshots/70-r7-window-example.png` … `77-r7-phone-touch.png`; `docs/round-7/evidence/journey-windows/` (26 files); browser suite screenshots in `docs/screenshots/` (04–63 etc updated on R7 Windows).
- `windows/synthetic-backup/buildworks.json|backup.json` (captured synthetic backup); `windows/round7-windows-source.diff` (full source diff vs `1f8cf85`); `windows/final-commit.txt`.

## 9. Candidate handback & owner decisions

- Candidate running at http://127.0.0.1:8790 with twin-wing bench selected; data/exports only in `data/round-7-candidate` and `exports/round-7-candidate`; original live data and Round 5/6 instances preserved (8788/8789).
- Owner decisions remaining: confirm real measurements/site/code/manufacturer instructions for the synthetic examples; decide whether stale HTTP 500→409 mapping is desired; decide whether to run full launcher test with prior instances stopped; authorize a synthetic-only live provider test only if desired. These are not construction approvals.
