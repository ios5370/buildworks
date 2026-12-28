# BuildWorks Round 8 — Windows integration and local qualification report

> **Cleanup note (2026-12-28):** raw logs, screenshots, PDFs, exported packets, cloud evidence copies and the ~80 MB qualification ZIP were removed during repository compaction. This report is retained as the compact current qualification record; key machine-readable summaries are in `evidence/` with an index in `evidence/README.md`. See `../../TIMELINE.md` and Git history for the full chronology.

Date: 2026-12-28 (Windows 10 19045, Node v26.13.1, npm 11.20.0, primary display 1920×1080 at 100% OS scaling). Worktree `C:\Users\Owner\Desktop\BuildWorks-Round-8`, local branch **`round-8`**, created from the actual qualified Windows Round 7 commit **`f8c23fcb60fe58806742ef44e69b6eca30a0720b`** (`f8c23fc`). Its ancestry includes `1f8cf85` (Windows Round 6), `85258f6` (Windows Round 5) and required `56e4f2e`. **Not pushed, merged or promoted.** The final local commit is the HEAD of `round-8` containing this report (parent: `f8c23fc`).

## 1. Supplied Round 8 package and conflict reconciliation

- Extracted package inspected at `C:\Users\Owner\Desktop\BuildWorks-Round8-review\BuildWorks-Round8-Integration`: README, HANDBACK, GUIDED-UX, model-integrity, procurement-evidence, SERVER-DURABILITY, independent-server-probes, evidence logs/screenshots and the `BuildWorks-DeepSeek-Round8.md` prompt. Package docs/evidence copied into `docs/round-8`; `synthetic-exports` copied under `docs/round-8/synthetic-exports`; provenance copy under `docs/round-8/integration-provenance`.
- Package ZIP SHA-256 `f3f37d32af63f05e499a9808eda89a3aaa67cc4b674d1f04918761d38663ec71`; supplied `round8-source.patch` SHA-256 `eef4d7bb5f1d9128f97b838fdf4280bdaf8de365e35eb3fdc25ded3aef9a470a` matches `source-manifest.json`. All 54 `changed-files/` candidate files match candidate SHA-256 **54/54**. Provenance in `windows/provenance.json`.
- Patch is *incremental* against the cloud Round 7 snapshot `19eb4526…` (synthetic parent `31d8074a…`); true Windows history was not imported. Dry-run against `f8c23fc` with `git -c core.whitespace=cr-at-eol apply --check` failed **only** at `scripts/smoke-ui.mjs:221` because the Windows R7 worktree already carried stronger assertions on the same block. No repeated apply, no wholesale copy.
- Applied the patch once with `--exclude=scripts/smoke-ui.mjs` (53 files changed). `scripts/smoke-ui.mjs` was reconciled from the R8 candidate with every R7 fix retained (see ledger).
- Manifest base differences inspected before integrating: 37/54 exact, 13 genuinely new files, 4 differing:
  - `scripts/smoke-ui.mjs` — semantic conflict resolved as above.
  - `src/server/store.ts` — R8 durability/lock/migration changes applied cleanly; Windows R7 `seededExamples` line (including `round6.novel-bench`, `round6.heldback-rack`) preserved so fresh startup stays **13 → 13** and older workspaces still receive migrations once.
  - `src/engine/drillAccess.ts` and `tests/round7-access.test.ts` — CRLF/LF-only difference (reverse-applied normalized content equals local R7); patch applied cleanly, no semantic conflict.
  - `src/web/styles.css` is **not touched by the R8 patch**; the Windows R7 ≤1400 px roof fix (ridge SVG `max-height: 122px`) remains unchanged (`git diff f8c23fc -- src/web/styles.css` empty). R8 adds `src/web/guide.css` separately.
- No runtime data, old dependency tree, credentials, `node_modules`, `dist`, logs or synthetic old Windows data were imported from the package.

### Conflict / correction ledger

| ID | Location | Finding / overlap | Resolution and regression |
|---|---|---|---|
| C1 | `scripts/smoke-ui.mjs` | R8 patch hunk conflicted with R7 stronger checks (3D selection, 8×8 restore, freeze wording/artifacts). | Kept R8 Front-view multi-pixel real ray hit using `data-selected-solid`; also kept Windows settle + selected-panel text assertion. Kept R7 durable revision + matching analysis + 96×96 restore assertions (stronger than pill-only wait). Kept R8 `waitForSelector` plus R7 truthful held-draft HTML/JSON artifact verification. Adopted R8 real offline tick export/reload instead of R7 synthetic tick fixture. Broad UI final **55/55**. |
| C2 | `src/server/store.ts` + `src/server/fsLock.ts` | R8 durability/migration could have overwritten R7 seed flags. | Seed flags retained; startup 13→13 across real process restarts; second owner on another port refused; stale `server-owner.lock` and `workspace-write.lock` reclaimed only for demonstrably dead same-host owner; uncertain/corrupt locks fail closed byte-identically. |
| C3 | `src/web/styles.css` + new `guide.css` | R8 UI/task strip could shrink the 1366×768 roof viewport. | R7 CSS untouched; measured in final build at 1366×768: overflow 0, pitch card bottom **635.25 px**, linked ridge card bottom **682.02 px**, panel bottom 768; Round 5 browser **22/22**. |
| W1 | `src/server/index.ts` + `tests/round8-server-durability.test.ts` | Windows qualification found invalid inventory duplicates and invalid provider URL/settings returned HTTP **500** (refused, state unchanged, but server-error status/log noise). | Added explicit caller-validation mapping: invalid inventory rows and invalid provider settings/origins now return **400** without changing state; real filesystem save errors (with OS error code) still propagate as **500**. Regression test added in `round8-server-durability.test.ts`; final suite **16/16** in that file, **244/244** overall. Before: `status=500`; after: `status=400`. |
| W2 | Under-stair journey frozen packet | Independent auditor flags **2 `SPATIAL_DISCONNECTED` errors** in the under-stair packet: `Small measured bin` and the intentionally parked removable `access-panel` are loose solids with no modeled support/contact within 1 in. | **Not suppressed or tuned.** This is a real conservative physical-support finding for a synthetic fixture that parks a removable panel and leaves a loose bin on an unmodeled floor. Primary twin-wing bench packet independently audits **0 errors / 0 warnings**. Recorded as named blocker/hold; under-stair API counts remain 0 errors / 5 warnings. |

## 2. Fresh install, build, tests, acceptance (final working tree)

Evidence: `windows/final-verification.txt`, `windows/logs/cli-piped-json.txt`.

- Fresh `npm ci --prefer-offline --no-audit --no-fund`: exit 0, 151 packages, ~14 s (esbuild install-scripts warning only).
- `npm run build` (`tsc -b` + Vite): exit 0, ~2.9 s (chunk-size warning only).
- `npm test`: **244/244 passed**, 0 failed, **30 files**, ~52.2 s. Per-file counts are in `final-verification.txt`; includes Round 8 guided brief 7, model integrity 16, procurement 16, independent probes 10, server durability 16, decision diff 4.
- `npm run acceptance`: **21/21**, ~71.8 s, isolated temp data/exports. Includes key-presence-only provider statement (no live AI claim).
- CLI piped JSON: `npx tsx src/cli/index.ts projects --json --data-dir <isolated> | ConvertFrom-Json` exit 0, 13 projects parsed.
- Targeted partial-write fault injection: `tests/round8-server-durability.test.ts -t "removes partially written checklist pairs"` passed (log `logs/frozen-partial-write-vitest.txt`); older valid frozen packet byte-preserved, new incomplete pair removed, distinct retry succeeds.

## 3. Browser suites on fresh isolated Windows data (final build)

Each suite ran on its own fresh isolated data/exports directory and fresh server (port 8792 temporary; final candidate on 8791 untouched during tests). Logs in `windows/logs/`.

| Suite | Windows final result | Time |
|---|---:|---:|
| `scripts/smoke-ui.mjs` (broad UI, including R8 offline HTML tick/export/reload) | **55/55** | 107.2 s |
| `scripts/smoke-round22.mjs` | **41/41** | 43.6 s |
| `scripts/smoke-round3.mjs` | **49/49** | 86.7 s |
| `scripts/smoke-round4.mjs` | **26/26** | 18.5 s |
| `scripts/smoke-round5.mjs` | **22/22** | 21.0 s |
| `scripts/smoke-round8-guide.mjs` | **27/27** | 36.5 s |
| **Total assertions** | **220/220**, zero final console/page errors | |

Initial pre-fix logs (`*-initial.txt`) and final logs (`*-final.txt`) are both preserved. Fresh Windows screenshots from the guided suite are in `windows/guide-evidence/`; updated suite screenshots are in `docs/screenshots/` and evidence JSON in `docs/evidence/`.

### Novice Guide and real-browser audit

`windows/logs/windows-browser-audit.txt` + `windows/browser-evidence/browser-audit.json` + screenshots 80–90: **30/30 checks passed** (the preserved initial run `windows-browser-audit-initial.txt` reflects an intermediate audit-script assumption, fixed by auditing the truthful held-template artifact and using cut-label physical calibration; no product threshold was lowered).

- **1920×1080 desktop:** overflow 0, real 3D canvas 1332×521, sidebar 232 px, header contained, zero console/page errors.
- **1366×768:** overflow 0, canvas 778×193, header contained; compact sidebar collapses to enlarge canvas and reopens. Roof view measured pitch/ridge fit as above.
- **1093×614 (125%-equivalent narrow laptop):** Guide reachable, overflow 0. **CDP `Emulation.setPageScaleFactor(1.25)`** verified `visualViewport.scale=1.25`, visual width 1092.8 px, overflow 0. **Context `deviceScaleFactor:1.25`** at 1093×614 verified DPR 1.25 and overflow 0. Actual Windows OS scale was **not changed** (host is 100%); true OS-level 125% display mode remains a HOLD/owner recheck although CSS-equivalent, DPR and page-scale are all verified.
- **Tablet 768×1024 touch:** compact sidebar opens, selects a real project, auto-collapses; overflow 0; no page errors.
- **Phone 390×844 touch:** compact sidebar opens/taps project/auto-collapses; Guide, real 3D canvas (390×410) and Results focus panes work; overflow 0, header contained, no revision change, zero errors.
- **Guide content/handoff:** optional on existing projects beside Design; all five groups present (Measure & limits, Shape design, Check fit & details, Materials & shopping draft, Build sequence); 18 tool checkboxes, independent no-rips and owned-tools hard rules; explicit planning draft/not construction approved; honest estimated/unpriced wording; expert Design/Layers/Palette/Needs/Objects/Library inspector still reachable. Full measured-brief flow covered by `smoke-round8-guide` (12 ft + 3000 mm mixed units, blank rejection, preview/discard, atomic commit exact 144×118.110236×96 in, guided component add, real solid finder selection, obstacle, undo/redo, shopping draft, phone project menu, real noncommitting what-if preview, simulated connection reset + deliberate retry with same UUID/bound revision).
- **Keyboard/accessibility:** 12 Tab stops traverse named real controls with visible 2 px outline; new-design modal keeps 14 Tabs inside, closes on Escape, returns focus to “New design”; accessible-name heuristic checked **140 interactive controls, 0 unnamed** (heuristic only — not a full screen-reader/WCAG audit). No live regions/headings were detected by the narrow heuristic query on this workspace; screen-reader testing remains HOLD.
- **Tabs/preserved workflows:** browser suites exercised Validation, BOM, Cut list, Purchases, Stock, Assembly, Operate, Audit, Shed solver, Layers, Floor Layout, Compare, Revisions, Exports/print; index, journey and browser evidence show no old-workflow regression.

## 4. Real local qualification of previously unavailable paths

### 4.1 Server, filesystem, locks, provider and native Windows paths

`windows/windows-server-qualification.ts` → `windows/server-evidence/server-checks.json`: **43/43 checks passed** (log `windows/logs/windows-server-audit.txt`). Disposable fixtures only; no live data or real credentials.

- **Corruption/recovery/schema:** corrupted primary (including invalid UTF-8 binary bytes) recovers verified backup while preserving exact corrupted bytes in `.corrupt-*` and backup byte-for-byte; malformed primary+backup fails closed preserving both exact files and never seeds an empty workspace; workspace schema 99 and future inner project schema 99 fail closed leaving primary/backup exact; rename→undo→redo round-trips and reopens with revision 2; stale expected revision refused with bytes unchanged.
- **Interrupted saves:** real Windows read-only primary (`chmod 0444`) caused real `EPERM` on atomic rename; in-memory state rolled back, primary bytes stayed identical, no `.tmp-*` left; after permissions restored save/reopen succeeds. (ENOSPC and partial frozen pair injection are covered by the passing durability vitest suite.)
- **Locks/concurrency (real separate processes):** first server owns `server-owner.lock`; second server on a different port with the same data folder exits non-zero “already open” and never listens; forced kill leaves lock stale, restart reclaims dead-owner lock; uncertain-host and unreadable locks exit non-zero without altering lock or seeding data. Dead-owner `workspace-write.lock` reclaimed on commit; uncertain owner blocks commit with primary/lock byte-preserved.
- **Repeated startup / lost reply:** fresh workspace remains **13 → 13 → 13** projects across real stop/restart/stop with same active project and persisted data file. A committed chat request replayed after process restart with the same durable `requestId` returns `duplicate:true`, `changed:false`, revision unchanged; same ID with different message returns 409.
- **Frozen shopping pairs:** two real freezes create distinct complete `.json`+`.html` pairs, state `draft-held`, `canReleaseShopping:false`, `canReleaseFabrication:false`; prior pair byte-unchanged; no temporary/half files. HTML has `FROZEN shopping revision` and `DRAFT - NOT CONSTRUCTION-APPROVED`; JSON snapshot has truthful `buildworks-frozen-shopping-revision` format.
- **Inventory / offcuts / deduction:** duplicate inventory IDs rejected 400 with state unchanged; bulk deduction applied once with 8 rows, identical retry receipt-only (`duplicate:true`) with identical quantities, later fingerprint refused 409. Two synthetic projects sharing one physical shop-stock copy: second project refused 400, inventory not auto-deducted by journal; salvaged offcut created once, duplicate salvage refused 400, cross-project single consumption allowed once, second consumption refused 400, offcut remaining 0, inventory qty unchanged (recovered stock not auto-added).
- **Exports/ZIP/native open-folder/audit:** two exports are distinct complete 26-file folders+ZIPs with no `.staging-*`; ZIP entries valid, extraction complete; ZIP download bytes exactly equal archive; traversal download refused 404; native Windows `/api/exports/:folder/open` returned 200 `{ok:true}` with exact real folder path (Explorer spawn; server stayed healthy); independently extracted frozen export packet passed standalone `scripts/audit-fabrication.ts` exit 0, `ok:true`, 0 errors/0 warnings (`windows/server-evidence/export-audit.json`).

### 4.2 Real Windows DPAPI, origin binding, re-entry/move recovery, provider safety

- **DPAPI:** real Windows PowerShell `ProtectedData` current-user encryption via `/api/provider/credential` with a disposable synthetic loopback key. Stored `provider-credential.dpapi` is base64 ciphertext, contains no plaintext key; key never appears in `/api/provider/status`, `/api/provider/test`, `/api/state`, project data or recorded evidence/logs; status reports `hasKey:true`, `keySource:"Windows DPAPI origin-bound credential"`. Synthetic loopback origin 1 receives it once; origin 2 receives zero calls. Changing provider base URL blocks old key (`hasKey:false`, `configurationBlocked:true`, 0 calls, no local fallback). Explicit re-entry rebinds to origin 2 and succeeds. Copying workspace folder to new directory decrypts and succeeds for same Windows user + origin. Legacy raw-key-style DPAPI blob (decrypted payload raw key, not v2 envelope) is blocked and never sent; explicit re-entry migrates to encrypted origin-bound record. Delete removes file and reports no key. No synthetic key strings found in runtime evidence/logs.
- **Provider URL validation:** deceptive host, embedded userinfo, query string and non-HTTPS/ftp origins all rejected 400 leaving settings unchanged.
- **Malicious/failed loopback provider via real HTTP chat:** redirect refused before target (0 target hits), no silent local-parser fallback, no revision change, no key leak; >2 MiB response refused/bounded with no mutation; provider staged note then attempted hard user constraint removal → all staged changes discarded atomically (no note, constraint unchanged, revision unchanged, no staged note in primary); what-if provider preview noncommitting and commits only by single-use token (second commit refused), cancel prevents later commit; delayed loopback provider timed out at 60 ms with zero tool executions. Redirect/oversize/malicious response texts checked in memory for key leakage. No hosted provider called.

### 4.3 Offline HTML checklist and print/PDF calibration

- **Offline file (real `file://`, persistent browser profile, offline mode):** exported frozen `shopping-checklist.html` opens directly from disk with no server; initial status truthfully says ticks are local/not yet saved; ticking owned+packed reports `Saved offline for this revision`; full browser close/reopen offline restores both ticks; Export ticks downloads `buildworks-shopping-ticks` JSON bound to project/revision/fingerprint with actual ticks; phone layout overflow 0. Reconcile via API: applied once revision 1→2, exact retry `duplicate:true`, stale revision 409 with revision unchanged and state retained.
- **Failed local storage:** overriding `Storage.prototype.getItem/setItem` to throw yields explicit initial read warning and post-click “could not save locally… Export ticks now” warning (no false “saved” status); Export ticks still downloads JSON containing the current tick.
- **Print/PDF:** the 1:1 rafter template is truthfully **held** by modeled roof deck/seam findings; its HTML/PDF contains the held/not-for-cutting notice, and offers no calibration bar or cut template (PDF 49 KB, 1 Letter page 612×792 pt). Physical-size print calibration on real cut-label output measured cards at **340.797×97.906 CSS px = 3.55×1.02 in** at 96 px/in with print toolbar hidden; Chromium generated real PDFs: cut labels **6 pages Letter 612×792**, drawing set **17 pages letter landscape 792×612**, both valid `%PDF-1.4`. **Physical printer/ruler measurement remains HUMAN/PHYSICAL HOLD**; automated check verifies CSS absolute units and PDF page boxes only.

## 5. R7 external-agent journeys on integrated R8 source

`node --import tsx scripts/round7-journeys.ts` with explicit isolated data/exports and Chromium, exit 0 (~14.2 s). Evidence `windows/journeys/` (25+ JSON/PNG + copied final export folders/ZIPs under `journeys/exports/`; exports also in `windows/journeys/exports/`). Production candidate has no provider key; journey provider status `hasKey:false`.

- **Twin fold-down rolling bench:** rev **8**, **0 errors / 26 warnings / 26 passes / 9 infos**; 3D/two-wing/door-drawer/clearance/stability/transport checks; real preview/discard/commit thickness 0.75→0.472 in maintaining 38.5 in top, undo/redo, stand removal preview/commit; independent in-app packet audit **ok, 0 errors / 0 warnings**, 28 checks; independent CLI audit on exported frozen packet **exit 0, ok, 0/0**, 31 cut units/cuts, 6 shop-stock + 1 purchased stock copies, 8 purchase lines, 9 hardware lines.
- **Under-stair storage:** rev **5**, **0 errors / 5 warnings / 6 passes / 3 infos**; real obstruction/keep-out/removable panel/door/bin motion; collision repaired; dependent shelf width edit changes only `n_f31f58ae:cmp-part-mid-shelf`; export created. **Independent CLI audit on its frozen packet: exit 1, 2 `SPATIAL_DISCONNECTED` errors** (loose `Small measured bin` and intentionally parked `access-panel` unsupported in packet geometry). This is reported as a named physical-support hold, not hidden or weakened.
- Journey restore proof via new Store on copied durable file passes bench rev 8 / under-stair rev 5. Journey `zoom-attempt.json` records keyboard zoom unverified (`verified:false`); the separate CDP page-scale check in §3 verified 1.25.
- Journey conversation UI/strings match R8 handback counts (bench 0/26/26/9; under-stair 0/5/6/3); no fake hosted-provider claim.

## 6. Remaining named blockers / holds

- **Live hosted AI provider: HOLD.** No authorized hosted provider key present (`hasKey:false`); no hosted call attempted. Mock loopback provider and key-free local parser cannot prove hosted model behavior.
- **Under-stair loose items: HOLD/blocker** from independent packet audit (2 spatial-disconnection errors for intentionally loose bin/parked access panel); not suppressed.
- **Human/physical approvals: HOLD.** Manufacturer mounting/load/ratings/kinematics, saw mounting/conversion, framing/load-path/stability/deflection, local jurisdiction/code/permits/site/soil/wind/snow, weather/flashing/WRB, deck/masonry/ICF engineering, actual supplier stock/price/availability and physical worksite approval remain unresolved. Zero packet errors = bounded reconciliation only; not construction, fabrication, shopping or purchase authorization. Twin-wing bench remains planning hold with `canConstruct:false`.
- **Automated-environment limits: HOLD/PARTIAL.** Actual Windows OS 125%/150% display setting not changed (emulated via 1093×614, DPR 1.25, CDP page scale 1.25); physical printer/ruler calibration, real touchscreen hardware, full screen-reader/WCAG audit, true abrupt power-loss/ENOSPC hardware, cross-user DPAPI and live store checkout remain unexercised.
- **Launcher end-to-end: PARTIAL.** All `.ps1` launchers parse with 0 errors under Windows PowerShell 5.1 and are ASCII-only; `.cmd` wrappers exist (`windows/launcher-validation.txt`). Full `scripts/start.ps1` end-to-end not run because its discovery range 8787–8805 would reopen preserved 8788/8789/8790 instances. Equivalent real subprocess startup/second-owner refusal/dead-owner recovery/repeated startup was exercised on isolated ports.
- **API observations:** stale operation / stale-preview / missing-preview commit refusals still return HTTP 500 with explicit conflict text (non-committing; no bypass), while stale freeze fingerprint and stale portable ticks return 409. This was a Round 7 owner-decision observation; not broadened in R8 beyond the validated 400 input corrections above.

## 7. Evidence index

- `docs/round-8/qualification/WINDOWS-QUALIFICATION.md` — this report.
- `windows/final-verification.txt` — final fresh install/build/test/acceptance timings and per-file counts.
- `windows/logs/` — final and initial browser suite logs, Windows browser/server audit logs, journey log, CLI piped JSON, targeted frozen partial-write vitest log.
- `windows/provenance.json`, `windows/launcher-validation.txt` — package/patch hashes, base comparisons, apply/reconciliation provenance, launcher parse/ASCII validation.
- `windows/server-evidence/` — `server-checks.json` (43/43), `store-qualification.json`, `dpapi-qualification.json`, `provider-malicious.json`, `export-bundle-result.json`, `export-audit.json`, subprocess server logs.
- `windows/browser-evidence/` — `browser-audit.json` (30/30), PDFs (`cut-labels.pdf`, `drawing-set-print.pdf`, `rafter-template-held.pdf`), exported ticks JSON, offline checklist, screenshots 80–90.
- `windows/guide-evidence/` — fresh Windows guided-browser run screenshots.
- `windows/journeys/` — R7-style external-agent journey evidence, bench/under-stair audit JSONs, HTTP transcript, screenshots, copied final synthetic export packets.
- `docs/round-8/` — supplied R8 handback docs, implementation reports, evidence, synthetic exports and provenance.
- `docs/screenshots/`, `docs/evidence/` — updated final browser-suite artifacts.
- Local handback package: `docs/round-8/qualification/BuildWorks-Round-8-Windows-Qualification.zip` (clean source snapshot, diff vs `f8c23fc` and supplied patch, all qualification evidence/logs/screenshots/PDFs, commands).

## 8. Candidate handback and owner decisions

- Clean R8 candidate is left running at **http://127.0.0.1:8791**, build label `Round 8 candidate`, commit stamped to the actual final `round-8` HEAD, isolated data `C:\Users\Owner\Desktop\BuildWorks\data\round-8-candidate\` and exports `C:\Users\Owner\Desktop\BuildWorks\exports\round-8-candidate\`, with the R8 twin-wing bench selected. Original live data and Round 5/6/7 instances on 8788/8789/8790 are preserved untouched. Candidate verification evidence is stored in the candidate data directory (`candidate-verification.json`) and in the final handback.
- **Owner decisions still open:** confirm final visual/novice experience and real field measurements/site/code/manufacturer instructions; decide whether loose parked/removed items in under-stair fixtures should be modeled as supported stored items or remain a held packet; decide whether to remap remaining stale/missing preview/operation 500 statuses to 409/404; authorize any hosted-provider test only if desired; decide whether to run full launcher end-to-end with prior instances stopped. Automated verification is not construction release or owner approval.
