# RESUME — BuildWorks handback

**Current working revision:** v1.0.0 application with revision-2 brief additions; see `STATUS.md`, `docs/QUALIFICATION.md`, `docs/evidence/` for the latest run. Runtime data is `data/buildworks.json` (user projects/revisions live there; do not reset for handback unless intentionally creating a demo run).

## Commands

```
cd C:\Users\Owner\Desktop\BuildWorks
Start BuildWorks.cmd            # double-click; also BuildWorks.cmd alias. Reopens existing instance if running.
Stop BuildWorks.cmd
Repair BuildWorks.cmd           # npm ci + build + tests + restart
npm run build
npm test                        # 70 tests across 6 files (round3 adds 12)
npm run acceptance              # tests + evidence + example bundle
node scripts/smoke-ui.mjs       # needs server running on clean seeded data for deterministic results
npm run bw -- help              # CLI / agent
```

Server: loopback only, first free port from 8787; health `/api/health`; logs `logs/server.out.log` / `server.err.log`; launcher PID `data/server.pid`.
(Note: avoid invoking the batch file as `cmd /c Start BuildWorks.cmd` — `start` is a cmd builtin and will be misread. Double-click it, use `BuildWorks.cmd`, or call `powershell -File scripts\start.ps1`.)

## How to replay both journeys

1. Reset only if you want the deterministic UI smoke state: stop server, move/backup `data/buildworks.json`, start server, run `node scripts/smoke-ui.mjs`. This seeds the workspace and drives both journeys, saves screenshots, exports, library snapshots and leaves the accepted shed project active.
2. **Garage workbench:** open project “Rolling workbench for six lidded totes”, Conversation, paste the prompt from `docs/JOURNEYS.md` Journey A. Expect 1 error (totes do not fit at 36 in). Use suggestions: “Leave the top height alone, use the taller casters I already own, and show what stops fitting.” → “Set height to 43” → 0 errors, 6 tote motions → “Move the drawer to the other end.” → TD→DT → “Put two copies into my garage, flip one, and let me change just the left one.” → “set the left one height to 42”. The small fixture will show real collisions for two copies; an empty larger garage test in `tests/v2.test.ts` proves clean two-copy placement.
3. **Tennessee shed:** open “Detached storage shed — Tennessee scenario”, Conversation, paste the shed prompt from README/JOURNEYS; then try the two follow-up sentences and the store-cuts sentence. Shed solver tab shows candidates/relaxations. Purchases tab has portable checklist, freeze, reconcile ticks.

## Next highest-impact experiment

1. Build a **physical event journal** (append-only bought/cut/damaged/returned/installed events per project/inventory, independent of design undo) and a **cut-short reallocation workflow**: pick a cut unit/board, enter actual remaining length, mark cut short, re-run allocator with the shortened stock, report minimum additional purchase and only affected parts; never roll back physical events on undo. This is the biggest explicit gap in the v2 day-in-the-life brief.
2. Add a **what-if preview branch** (solve/validate without committing; side-by-side diff) and cancellation token for long work.
3. Propagate sheet-goods thickness/actual-dimension substitutions through generator geometry (currently only inventory actual dimensions and item/hardware substitutions rerun fully; catalog sheet thickness edits produce mismatch/unmakeable rather than regenerating panels).
4. Single-slope shed roof system + roof-edge/seam detail checks; provider success-path test via local mock server.

## Known limitations / credentials

- No AI API key configured in environment → live provider tool loop not exercised live; key-free local parser is tested. Env vars: `DEEPSEEK_API_KEY`, `BUILDWORKS_API_KEY`, `OPENAI_API_KEY` (server-only).
- No live retailer prices/stock; sample estimates and verified-identity-without-price entries are labeled.
- TN local jurisdiction, permit/zoning, site loads/soils, final products and sealed engineering remain unresolved by design.
- Single-slope roof, decks, ICF, houses, native SKP writer, certified guillotine cut sequence, offcut auto-return and snapshot propagation are not implemented. Details: `REMAINING-WORK.md`, `docs/EVIDENCE-MATRIX.md`.

## Do not break

- All edits through `src/engine/operations.ts` / server Store revisions; never edit generated outputs or invent a second BOM.
- `.dock-body > * {flex-shrink:0}` CSS rule and sheet allocator material+thickness bin check.
- PowerShell scripts must remain ASCII-only (Windows PowerShell 5.1 misreads UTF-8 em dashes as smart quotes).
- Launcher scripts `*.ps1` and `BuildWorks.cmd`/`Start BuildWorks.cmd`; keep user data under `data/` when updating.


## Round 3 state (2026-12-27)

- Live app on http://127.0.0.1:8787 (PID in `data/server.pid`): active **Intermittently heated workshop shed - water, air & insulation rev 2** (0 errors, 14 warnings, 10 passes, $3,185.70 checkout); accepted shed rev 11, doorway buildup rev 2, 11 projects, journal 0.
- New in Round 3: black outline on every modeled solid; pre-optimization stock compatibility gate + copy/quantity fixes; independent `fabrication-manifest.json` + `npm run audit:fabrication -- <export-folder>` CLI; exact unit→solid traceability; master true-scale Floor Layout (stage tab, SVG/PNG/PDF); visual-only layer tree; water/air/insulation/planter containment engine and seeded resolved workshop example; task-mode UI, in-flow toasts, buildup detail stage default, phone overlay nav.
- Final verification: build PASS; `npm test` 70/70; acceptance 21/21 (17-file bundle + ZIP); clean isolated browser smoke 53/53 + 41/41 + 49/49; independent audit all 11 seeded projects PASS and live resolved workshop export PASS (91 units, 91 cuts, 82 stock copies, 22 hardware lines, 66 packs, 0 errors/0 warnings).
- Full handoff: `docs/round-3/report.md`, `rule-coverage.md`, `source-register.md`, `fixtures.md`, `examples/`, `docs/evidence/`, screenshots `04…51`.
- Do not reset `data/buildworks.json` for handback. Test automation must use port 8799 + `%TEMP%\bw-r3-test`. Pre-Round-3 backups are ignored in `docs/round-2/backups/`.
- Remaining highest-value work: in-app audit findings/navigation + corrected-revision export; executable guillotine cut sequence/label printing/auto shared remnant return; manufacturer hinge/slide/tool-access verification; windows/decks/CMU/ICF engines from verified current official sources; floor-layout tiled print/custom arrangement/server raster; full phone/touch + accessibility audit; live provider/retailer evidence.
