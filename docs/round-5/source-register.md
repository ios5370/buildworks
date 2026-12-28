# Round 5 source register and claim status

Date: 2026-12-28. Local branch `round-5`, not pushed.

## New packages

| Package | Version | Licence | Where used | Verification / notes |
|---|---|---|---|---|
| `polygon-clipping` | 0.15.7 (pinned `^0.15.7`, lockfile resolves 0.15.7) | MIT | Runtime: `src/engine/roofGeometry.ts`, `src/audit/fabricationAudit.ts` (and transitively `clearances.ts`, manifest, drawings) | Installed from npm registry; licence read from package metadata; used for exact 2D polygon intersection/difference/union of finished profiles and cut-waste replay. Deterministic, no network, no native binary. |
| `three-bvh-csg` | 0.0.19 (pinned `^0.0.19`) | MIT | **devDependency only**: `scripts/roof-geometry-benchmark.ts` | Installed from npm registry; licence read from package metadata; not imported by runtime source. Evaluated and rejected as the authoritative kernel (see `benchmark.md`). |

No new models, fonts, assets, data feeds, external APIs or hosted services were downloaded or configured. `three` 0.188.0, React 19, Express 5, JSZip, lucide-react, Vite, Vitest, TypeScript, tsx and Playwright-core (dev) remain as pinned in Round 4.

## What Round 5 added without external sourcing

- **Finished roof geometry** (`src/engine/roofGeometry.ts`) is original repository code: explicit datums (ridge center, support lines, wallTop seat, rafter-top reference plane), ridge board, rafter profiles, ridge-end plumb cut, derived birdsmouth seat/heel notch, tail cuts, sheathing/covering, gable pentagon, trimmed side-wall sheathing, cut-stock replay and joint checks. The numeric reference fixture table in `tests/round5.test.ts` / `fixtures.md` is an independent check input supplied with the Round 5 assignment; the production model is exercised separately against it.
- **Fabrication semantics** (stock-local blank, ordered cuts, long/short points, stations, kerf, miter vs blade bevel, field checks, 1:1 template with calibration bar) are **fabrication-planning aids only**. They assume an ideal crosscut/notch with stated saw kerf; they do not model actual saw condition, blade deflection, operator skill, lumber defects or machine guarding, and are not a certified cut program or code-compliant framing design.
- **Roof structural checks** (ridge face contact, bearing width, notch fraction/throat, blank fit) are conservative geometric screening rules, not adopted building code, NDS span tables, wind/seismic design or sealed engineering. Jurisdiction, code edition, site loads and inspections remain unresolved. The ridge-face thresholds (plumb-face contact vs board depth) are geometric consistency checks explicitly described as such; the member selection is never silently resized.
- **Auditor roof replay** (`src/audit/fabricationAudit.ts`) independently reconstructs polygons from evidence and uses `polygon-clipping` for boolean comparisons, with its own angle/datum checks. It is a package-integrity and geometry-consistency check, not construction authorization.
- **Sections, wall-seat, fabrication SVG and printable HTML template** (`src/engine/roofDrawings.ts`) are generated locally from the same revision analysis using system fonts only; no external assets.
- **Windows DPAPI credential storage** (`src/server/credentials.ts`) uses the operating system's built-in `System.Security.Cryptography.ProtectedData` (CurrentUser scope) via PowerShell. No third-party vault or network call is involved. The stored key is backend-only, never returned, logged, or written to workspace/project/export data. Non-Windows platforms are explicitly unsupported for stored keys; environment variables remain the only path there. No live provider key was available during Round 5, so no hosted model response is claimed or shown; provider plumbing is tested with the local mock (Round 4 tests) and the DPAPI round-trip test.
- **External-agent CLI route** was exercised against isolated data via typed operations (`docs/round-5/transcripts/external-agent-cli.txt`). It uses no LLM.
- **Synthetic owner fixture** (`scripts/build-roof-fixture.ts`, `docs/round-5/fixtures/*.json`) uses only engine-generated solids for a stated synthetic 8×8 shed at 3:12; it is not an owner's real project file. Owner-supplied screenshots (`owner-overlap.webp`, `owner-overlap2.webp`) are included unmodified as private evidence.

## Previously recorded sources still applicable

- Round 4 (`docs/round-4/source-register.md`), Round 3 (`docs/round-3/source-register.md`) and Round 2 (`docs/round-2/source-register.md`) registers remain in force for material/use qualification heuristics, physical envelope screening, guillotine cut plans, LUS26Z nail/screw schedules, sample catalog prices, planning R-values/permeance and unverified research leads (BASC/DOE/BSESC/Tennessee permit FAQ, Blum, TANDEM, Fox Blocks, DCA 6, Andersen, Sweet Home 3D, MakeHuman). None were upgraded to manufacturer-verified or code-adopted evidence in Round 5.
- Provider status: no API key in the environment or stored credential during qualification runs (checked by presence only; values never printed). Live conversational AI remains unverified.

## Third-party/rights notes

- New original code is authored for this repository; `polygon-clipping` and `three-bvh-csg` are MIT-licensed npm packages recorded in `package.json` / `package-lock.json`; no source was copied from them into repository files beyond normal import usage.
- Frozen Round 3 packet (`docs/round-4/frozen-round3/`) remains an unmodified synthetic example for legacy audit verification.
- No secret keys, private inventory/user data or local backups are included in tracked files or in the private review ZIP. Initial provider credential test used a redacted synthetic key value; the stored DPAPI blob itself is never exported.
- Round 5 was not pushed to any remote; private review ZIP is local only.
