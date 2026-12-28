# BuildWorks — append-only operations timeline

This is the current operational history of BuildWorks. **Append-only:** add new dated entries at the bottom; do not rewrite or delete earlier entries. Commit hashes are local Git history references; historical round documentation removed during repository cleanup remains available in Git history.

## 2026-12-27 — Initial integrated workbench

- **`e17b0bb`** — BuildWorks: integrated construction-planning workbench (revision 2 journeys, portable shopping checklist, deterministic engine, UI/CLI/tests/exports).
- Established one authoritative deterministic engine for design, stock/cutting, shopping, checks, exports and UI/CLI/tests.

## 2026-12-27 — Round 2 / 2.2

- **`af81695`** — Round 2/2.2: connection library, physical journal, floor buildup, preview/Q&A, solid caps, stocked palette, bidirectional BOM, interactive mechanisms.
- Added revisioned workspace/API, preview/commit/stale guards, inventory/catalog, portable checklist and first browser/acceptance matrices.

## 2026-12-27 — Round 3

- **`7661c3d`**, **`02eabca`**, **`5b11ac8`** — Round 3: physical stock compatibility and copy/quantity fixes; independent fabrication manifest/auditor; true-scale floor layout; layers; water/air/insulation/planter containment; UI task modes and overflow fixes.
- Qualification moved from counts alone to independent packet replay and browser evidence.

## 2026-12-27 — Round 4

- **`08a8dc2`**, **`687eb96`** — Round 4: independent auditor blind spots, derived qualification, physical envelope diagnosis, in-app audit panel, cutting order, labels/tiled/phone workflows, cross-project offcut carry, unseen bench brief, mock provider tests and live verification.

## 2026-12-27 — Round 5

- **`56e4f2e`**, **`85258f6`** — Round 5: roof joint repaired from finished profiles; live pitch preview/commit; linked ridge/wall-seat and rafter fabrication; roof auditor; native polygon kernel; backend-only Windows DPAPI credential entry; build label/commit stamp; always-visible taskbar indicator and launcher discovery fixes.

## 2026-12-27 — Round 6

- **`1f8cf85`** — Round 6: corrected roof edge/panel/ridge/contact geometry; generic typed composed assemblies; composed motion/access analysis; novel rolling bench and held-back rack examples; cross-sheet guillotine reassignment; moving-vs-moving fix; tests, evidence and docs.

## 2026-12-27 — Round 7 Windows qualification

- **`f8c23fc`** — Round 7 Windows integration/qualification on top of actual Windows Round 6 history:
  - Integrated supplied Round 7 source once; resolved browser oracle overlaps and real Windows defects (1366×768 ridge clipping, repeated-startup seed drift).
  - Broad UI 53/53, R2.2 41/41, R3 49/49, R4 26/26, R5 22/22; tests 174/174; acceptance 21/21.
  - External-agent bench/under-stair journeys, window/deck/CMU/ICF examples, roof/seam compare, actual CDP page scale, phone touch, accessibility heuristic, restore/startup evidence.
  - Round 7 candidate preserved on 8790 at the time; no push/merge.

## 2026-12-28 — Round 8 integration and Windows qualification

- **`5ab0690`** — Round 8 Windows integration and qualification, parent `f8c23fc`:
  - Supplied incremental R8 patch verified against manifest (54/54 candidate files; patch hash matched); applied once with only `scripts/smoke-ui.mjs` manually reconciled to retain stronger Windows Round 7 assertions plus R8 ray-hit/real-offline-tick changes. Round 7 roof CSS preserved unchanged; seed migration flags preserved (fresh startup 13→13).
  - Final gates: fresh `npm ci`, build, **244/244 tests** across 30 files, acceptance 21/21, CLI piped JSON.
  - Browser suites on fresh isolated data: **220/220** (broad 55, R2.2 41, R3 49, R4 26, R5 22, guided R8 27), zero final console/page errors.
  - Real local qualification: server checks 43/43 and browser audit 30/30 covering corrupted/future data, real read-only EPERM rollback, dead-owner/uncertain locks, second-process refusal, lost-reply request-id dedupe across restart, frozen shopping pairs/partial-write test, one-time inventory deduction, cross-project offcut provenance, export/ZIP/audit/Explorer open-folder, real Windows DPAPI synthetic origin-bound credential lifecycle, malicious/redirect/oversize/timeout provider safety, offline `file://` tick persistence across browser close/reopen + failed storage, cut-label print calibration and real Chromium PDFs.
  - Windows-discovered correction: invalid inventory/provider input mapped from HTTP 500 to 400 with unchanged state and regression test.
  - Journeys: bench rev 8 0 errors / 26 warnings / 26 passes / 9 infos; API and independent frozen-packet audits 0/0 (31 cuts, 6 shop-stock + 1 purchased copies, 8 purchase lines, 9 hardware lines). Under-stair rev 5 0/5/6/3; independent audit flags 2 `SPATIAL_DISCONNECTED` errors for intentionally loose small bin/parked access panel, retained as a physical-support hold (not suppressed).
  - Named holds: live hosted provider (no key), under-stair loose-item support, all manufacturer/load/code/site/warehouse/physical approvals, physical printer/ruler, true OS 125%, screen-reader/real-touch hardware limits. Round 8 candidate preserved on 8791; no push/merge.

## 2026-12-28 — Canonical folder cleanup (pass 1)

- **`5329be6`** — Repo hygiene: made `C:\Users\Owner\Desktop\BuildWorks` the single canonical repository/source/build folder for Round 8 and all future builds.
- Checked out `round-8` directly in `BuildWorks`; recorded in `AGENTS.md` that future rounds use in-place branches and isolated `data/round-N-candidate` / `exports/round-N-candidate` folders, with no sibling Desktop worktrees.
- Removed obsolete sibling worktrees (`BuildWorks-Round-6/7/8`), stale temp Round 4 baseline, extracted review/integration bundles (`BuildWorks-Round-7-review`, `BuildWorks-Round8-review`), old Desktop prompt/review ZIPs, and old Round 5/6/7 candidate data/exports/logs. Stopped obsolete candidate processes on 8788/8789.
- Freed about 962 MB of disposable `%TEMP%\opencode` BuildWorks test artifacts.
- Preserved original live data (`data/buildworks.json`, 12 projects, SHA-256 `71F29785D78B…`), live exports, Round 8 candidate data/exports, and updated Round 8 qualification package.
- Reinstalled/rebuilt from canonical folder and reran **244/244** tests; Round 8 candidate running from `BuildWorks` on 8791 at `5329be6`.
