# Round 8 compact qualification evidence

Retained during the 2026-12-28 repository cleanup to keep the qualification record compact and machine-readable. Raw logs, screenshots, PDFs, exported journey packets, supplied cloud evidence copies and the ~80 MB qualification ZIP were removed; they remain described in `../WINDOWS-QUALIFICATION.md`, `../../TIMELINE.md` and Git history.

| File | Purpose |
|---|---|
| `final-verification.txt` | Final Windows install/build/test/acceptance timings and per-file test counts |
| `provenance.json` | Package/patch hashes, base comparisons, apply/reconciliation notes |
| `server-checks.json` | 43/43 local Windows server/filesystem/DPAPI/provider/native qualification checks |
| `browser-audit.json` | 30/30 responsive/Guide/keyboard/offline/print-PDF browser checks |
| `journeys-summary.json` | External-agent bench/under-stair counts and provider mode |
| `audit-bench-independent.json` | Independent frozen packet audit of the bench: 0 errors / 0 warnings |
| `audit-under-stair-independent.json` | Independent frozen packet audit of the under-stair fixture: 2 retained spatial-disconnection holds |

Live candidate identity/health/audit snapshot is kept with the candidate runtime data in `data/round-8-candidate/candidate-verification.json` (not tracked).

No construction, fabrication, shopping or hosted-provider approval is implied. See the main report for all holds.
