# Reproducible fixtures, commands and recovery

## Commands

From `C:\Users\Owner\Desktop\BuildWorks`:

```
npm run build
npm test
npm run acceptance
# UI qualification on clean seeded data (use a separate data dir/port for automation):
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\stop.ps1
# for a disposable copy, set PORT=8799 + BUILDWORKS_DATA_DIR + BUILDWORKS_EXPORTS_DIR before `npm start`
node scripts/smoke-ui.mjs http://127.0.0.1:8799
node scripts/smoke-round22.mjs http://127.0.0.1:8799
```

The live/installed app remains on `127.0.0.1:8787`, data in `data/buildworks.json`, exports in `exports/`. Automation for this campaign used `127.0.0.1:8799` and `%TEMP%\opencode\bw-r2-test`. Live project data was backed up before work to `docs/round-2/backups/buildworks-before-round2.json` (local only, ignored by git; not published).

## Synthetic arithmetic fixtures (independent expectations)

1. **Connection bay:** 6 joists × 2 ends = 12 LUS26Z hangers. Demand = (40+10) psf × (16/12) ft × 8 ft = 533.333 lb. DF/SP nail floor 865; #9 screw conservative floor 990; single-ply nail 865×0.77 = 666.05. 25 hangers = 100 screws each group → 1 pack each; 26 = 104 → 2 packs each. 30 loose joist screws in stock on 26 hangers → stock 30, shortfall 74, one 100-pack to buy.
2. **Floor buildup:** subfloor 0.75 + plywood 0.375→0.5 + underlayment 0.125→0.25 + carpet 0.375 = 1.625→1.875; deltas +0.125 (plywood only), +0.25 (both); door gap 0.1875−0.25 = −0.0625 → interference 0.0625. Fixed base + locked finished floor at 1.625 conflicts with 1.875. Exterior framing-referenced sheathing delta 0.
3. **Sections:** 4×2×6 box horizontal cut area 24; vertical X area 12; void 2×2 at mid-height removes 4; rotated 45° yaw horizontal area remains 8 for 4×2 plan; gable 8×4×2 at mid-height width 4, depth 2 → area 8; circle radius 2 area within 3% of 4π; coincident top face produces no cap.
4. **Mid-swing collision:** cabinet base door pivot, obstacle at 45° arc radius 0.75×door width; t=0 and t=1 clear, t=0.5 blocked; first contact found by 60-interval scan + 6 bisection steps before 0.5 t.
5. **Offcut conservation:** salvage 70 in 2x6 offcut + short 61.8466 in rafter cut at 58 in → recovery prefers unconsumed offcut ($0), consumes it once, second recovery refused; second short cannot reuse consumed offcut (minimum purchase 1 × 2x6 × 8 ft, $7.50 default estimate).
6. **BOM labels:** first sorted part P001; each cut unit `partId#n`; local label `P001-n`; bins order matches allocator placements/cuts; linear first piece starts after end trim unless exact factory length.

## Seeded examples to inspect

| Project | Purpose | Expected initial state |
|---|---|---|
| Detached storage shed — Tennessee scenario (seed) / accepted rev 11 after smoke | Primary shed journey; accepted 8×8 zero-rip with explicit fasteners, sourcing ledger, physical journal entries after smoke | Smoke final rev 11, 0 errors, accepted relaxations recorded; 21 purchase lines (23 incl. store fee when 8×10) |
| Rolling workbench for six lidded totes | Garage fixture, tote height conflict, owned 4.5 in casters, bay layout, duplicate/flip independent override | Fresh: 1 tote-fit error at 36 in; smoke resolves to 43 in then copies |
| Doorway floor buildup — what-if finishes | Lock/door/exterior arithmetic, boundary fix, Compare previews, transition strip propagation | Fresh: 1.625→1.875 in, gap −0.0625, interference 0.0625, 2 errors (lock + door), 3 warnings incl. carpet suitability + exterior datum warning; boundary+unlock → 0 errors |
| Floor joist hanger detail — LUS26Z | Connection library positive case, card, exact takeoff, compare nail/screw | 12 hangers verified, 0 errors, 48 SD9112 + 48 SD9212, subtotal $50.20 observed-price snapshot |
| Empty garage space after smoke-round22 | Palette drag/drop to Plan and 3D, two human figures, reference-only objects | Figures 60 + 70 in, totes; no purchase delta from figures |
| Modular workbench with integrated storage | BOM view, Operate drawer/door, Q&A, original workbench journey | 0 errors, 1 warning (tool), BOM 41 bins in fresh base workbench |

## Recovery / next-session instructions

- Stop only BuildWorks: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\stop.ps1` (it checks `/api/health` and PID/port; does not kill unrelated node processes).
- Start: double-click Desktop **BuildWorks** shortcut or `BuildWorks.cmd`; `Start BuildWorks.cmd` works from Explorer. From cmd use `BuildWorks.cmd` (cmd misreads `start`).
- Repair: `Repair BuildWorks.cmd` (setup/rebuild/test/restart).
- Restore live data from backup only if needed: stop server, copy `docs/round-2/backups/buildworks-before-round2.json` to `data/buildworks.json` (backup is local, not in git). Confirm with `/api/health` and `/api/state`.
- If a test server on 8799 is left running, stop the PID listening on 8799 (not the 8787 server).
- Next highest-value increments: manufacturer-specific hinge/slide kinematics + drilling sheets, continuous tool-body access checks, guillotine cut-sequence solver + offcut auto-inventory, window/deck/CMU/ICF engines, provisional drag ghost/snap/align tools, and live-provider mock/credential testing.
