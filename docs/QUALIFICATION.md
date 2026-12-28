# BuildWorks current qualification report — Round 8

Date: 2026-12-28. Environment: Windows 10 19045, Node v26.13.1, npm 11.20.0, primary display 1920×1080 at 100% OS scaling. Canonical build folder: `C:\Users\Owner\Desktop\Projects\BuildWorks` (branch `main`, locally qualified Round 8 lineage; folder moved here from the Desktop root after qualification). Detailed report: `docs/round-8/qualification/WINDOWS-QUALIFICATION.md`; compact machine-readable evidence: `docs/round-8/qualification/evidence/`; chronology: `docs/TIMELINE.md`. This cleanup pass did not change app logic beyond moving test fixture paths out of deleted historical docs and updating seeded notes; final tests were rerun.

## Gate summary

| Gate | Result |
|---|---|
| Fresh `npm ci` / `npm run build` | PASS (151 packages; TypeScript + Vite build) |
| `npm test` | **244/244 passed**, 30 files |
| `npm run acceptance` | **21/21** (isolated temp data/exports; no live AI claim) |
| Browser suites on fresh isolated data | **220/220**: broad UI 55, Round 2.2 41, Round 3 49, Round 4 26, Round 5 22, guided Round 8 27; zero final console/page errors |
| Windows server/filesystem/DPAPI/provider/native checks | **43/43** |
| Windows browser/offline/PDF audit | **30/30** |
| External-agent twin-wing bench | rev 8: **0 errors / 26 warnings / 26 passes / 9 infos**; API audit **0/0**; independent frozen export audit **0/0** |
| External-agent under-stair | rev 5: **0 errors / 5 warnings / 6 passes / 3 infos**; independent frozen audit **2 `SPATIAL_DISCONNECTED` holds** (loose small bin, parked removable access panel) — retained, not suppressed |
| CLI piped JSON | exit 0, complete JSON parsed |

## What was exercised (Round 8)

- **Novice Guide:** blank measured starter, mixed-unit inputs (feet/metric), invalid measurement refusal, preview/discard, atomic exact commit, guided component add, real solid picker, obstacle/undo/redo, truthful draft and unpriced wording, optional Guide beside expert Design inspector, phone project menu, what-if preview and connection-reset retry with same request UUID/bound revision.
- **Responsive/accessibility:** 1920×1080, 1366×768 (roof pitch + linked ridge simultaneously visible: bottoms 635 px / 682 px), 1093×614 equivalent, tablet 768×1024 touch, phone 390×844 touch; 140-control accessible-name heuristic 0 unnamed; 12 keyboard stops with focus outline; modal Tab trap/Escape/focus return; compact sidebar open/select/auto-collapse; CDP page scale 1.25 and DPR 1.25 context overflow 0. Actual OS 125%, real touch hardware and full WCAG/screen-reader audit remain HOLD.
- **Local durability/security:** corrupted primary/backup exact-byte recovery and fail-closed future schemas; real read-only EPERM rollback; dead-owner server/write locks and uncertain-owner refusal; second real process cannot share data folder; 13→13 fresh repeated startup; lost-reply requestId dedupe across restart; frozen shopping complete pairs + injected ENOSPC partial-write test; one-time inventory deduction; cross-project single-copy stock/offcut provenance; export/ZIP/independent audit/native Explorer open-folder; real Windows DPAPI synthetic loopback key encryption, origin binding, explicit re-entry, folder move, legacy migration, deletion and no key leakage; malicious redirect/oversize/hard-constraint removal rejected atomically; what-if preview commit/cancel; provider timeout.
- **Offline/print:** exported checklist opened `file://` offline in persistent Chromium; ticks persisted across full browser close/reopen; bound export/reconcile once, duplicate retry, stale 409; failed local-storage warnings and export still works. Held 1:1 rafter template truthfully withholds cut template; cut-label print CSS 3.55×1.02 in at 96 px/in; generated PDFs valid (labels 6 Letter pages; drawings 17 landscape pages). Physical printer/ruler HOLD.
- **Correction during qualification:** invalid duplicate inventory rows and invalid provider URL/settings returned HTTP 500 → mapped to 400 with unchanged state and regression test (`round8-server-durability.test.ts` 16/16); real filesystem error codes still return 500.

## Holds / trust boundary

Live hosted provider: **HOLD** (no key, no call). Under-stair loose-item frozen packet: **HOLD** (2 spatial errors). Manufacturer mounting/loads/ratings/kinematics, saw conversion, structural/load/code/site/weather, store stock/prices, physical print, true OS scaling, full accessibility, cross-user DPAPI, abrupt power-loss and owner final visual/field acceptance: **HOLD**. Zero modeled/packet errors are bounded reconciliation only — not construction, fabrication, shopping or purchase authorization.

## Retained compact evidence

`docs/round-8/qualification/evidence/`: `final-verification.txt`, `provenance.json`, `server-checks.json` (43/43), `browser-audit.json` (30/30), `journeys-summary.json`, `audit-bench-independent.json` (0/0), `audit-under-stair-independent.json` (2 holds), `candidate-verification.json`. Raw logs, screenshots, PDFs, exports, cloud evidence copies and the ~80 MB qualification ZIP were removed during cleanup; their results are summarized here, in the detailed report, in `docs/TIMELINE.md` and in Git history.
