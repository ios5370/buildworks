# BuildWorks

BuildWorks is a local-first, deterministic construction-planning workbench: editable 3D/floor-layout models, inventory-aware cutting and shopping, movement/access/clearance checks, independent frozen-packet audit, portable checklists, and exported planning packets.

**Current build:** Round 8, running from this folder on **http://127.0.0.1:8791** (`Round 8 candidate`, active twin-wing bench planning hold). This `BuildWorks` folder is the single canonical source, build, candidate-data and runtime location for the current build and all future rounds.

## Quick start

Requirements: Windows 10/11, Node.js 20+ (tested on Node 26.13.1), npm, modern browser with WebGL.

```powershell
cd C:\Users\Owner\Desktop\Projects\BuildWorks
npm ci
npm run build
# Current isolated Round 8 candidate (do not overwrite original live data):
$env:PORT='8791'
$env:BUILDWORKS_DATA_DIR="$PWD\data\round-8-candidate"
$env:BUILDWORKS_EXPORTS_DIR="$PWD\exports\round-8-candidate"
$env:BUILDWORKS_BUILD_LABEL='Round 8 candidate'
$env:BUILDWORKS_COMMIT=(git rev-parse --short HEAD)
node --import tsx src/server/index.ts
```

Desktop shortcut `BuildWorks.lnk` launches `BuildWorks.cmd` in this folder. Use the isolated env vars above (or `scripts/start.ps1`) for candidates; keep automation on disposable data/exports.

## Verification

```powershell
npm test                 # 244 tests across 30 files
npm run acceptance       # 21 checks; writes generated docs/evidence and docs/examples (ignored)

# Fresh isolated data/exports per browser suite:
node scripts/smoke-ui.mjs http://127.0.0.1:8792
node scripts/smoke-round22.mjs http://127.0.0.1:8792
node scripts/smoke-round3.mjs http://127.0.0.1:8792
node scripts/smoke-round4.mjs http://127.0.0.1:8792
node scripts/smoke-round5.mjs http://127.0.0.1:8792
node scripts/smoke-round8-guide.mjs http://127.0.0.1:8792
```

Last qualified Windows results: **244/244 tests**, **21/21 acceptance**, **220/220 browser assertions**, external-agent bench/under-stair journeys, server/filesystem/DPAPI/provider checks **43/43**, browser audit **30/30**. See `docs/QUALIFICATION.md` and the compact Round 8 evidence.

## Data and safety

- **Original live data:** `data/buildworks.json` (12 projects) and live exports are preserved; do not reset or point automation at them.
- **Current candidate:** `data/round-8-candidate/` and `exports/round-8-candidate/` hold only isolated synthetic Round 8 journey data.
- Zero modeled errors/packet-audit errors mean bounded reconciliation only. Manufacturer mounting/loads/ratings, structural/code/site/weather approvals, actual stock/prices, physical printing, real-world field verification and hosted-provider AI (no key present) remain explicit HOLDs. Nothing here is construction, fabrication or purchase approval.

## Project map

- `src/engine/` deterministic model, generators, checks, allocator, analysis, reports.
- `src/audit/` independent frozen fabrication packet auditor/replay.
- `src/server/` loopback HTTP API, durable workspace store/locks, provider/DPAPI, exports.
- `src/web/` React/Three.js workbench UI and guided design flow.
- `src/cli/` command-line agent/terminal interface.
- `scripts/` launchers, acceptance, browser suites, journey/qualification helpers.
- `tests/` Vitest suites and `tests/fixtures/` current fixture inputs.
- `data/`, `exports/`, `logs/` runtime only (ignored); `dist/` built UI.

## Documentation

- **`ROUND-9-ROADMAP.md` — saved NEXT campaign (on the to-do list, NOT STARTED): Round 9 conversation-to-shop-rehearsal assignment, six review findings, acceptance journey, shop evidence and handback.** Read this first when resuming after the pause.
- `docs/TIMELINE.md` — append-only operations history (Round 1 through current cleanup/GitHub sync and project pause).
- `docs/QUALIFICATION.md` — compact current (Round 8) qualification report.
- `docs/round-8/qualification/WINDOWS-QUALIFICATION.md` — detailed Round 8 report; compact machine-readable evidence in `docs/round-8/qualification/evidence/`.
- `docs/round-8/` — current Round 8 handback and implementation reports.
- `docs/INTEGRATIONS.md` — dependencies and source/reference notes.
- `AGENTS.md`, `STATUS.md`, `REMAINING-WORK.md`, `AGENT_INSTRUCTIONS.md` — working policy, current state, backlog and agent/API contract.

History: earlier round artifacts were removed from the working tree during cleanup; full history remains in local Git commits and is summarized in `docs/TIMELINE.md`.
