# Remaining work / holds

## NEXT CAMPAIGN — Round 9 (saved in `ROUND-9-ROADMAP.md`, NOT STARTED)

The project is paused. **Start here when resuming:** read `ROUND-9-ROADMAP.md` in full. Round 9 is the comprehensive implementation campaign to investigate and correct the six Round 8 review findings and make ordinary conversation design genuinely useful:

1. **Support versus proximity:** two touching unsupported boards can evade the singleton isolation check; measure finite contact/load paths, not just 1-inch AABB proximity.
2. **Under-stair rev 5:** small bin/access-panel/floor/shelf datums, why the large bin escaped; model installed/stored/parked/removed states and real supports.
3. **Twin-wing bench rev 8:** separate actual contacting solids from motions tested; drawer/wing/door collision attribution, adaptive/refined motion checks, valid ordered sequence.
4. **Physical completeness:** Drawer 2 front+bottom missing sides/back; 18 in runners vs 14/15 in bottom depth; deployed stands vs parked, panel seams, insert support, hinge/caster/shelf/racking completeness.
5. **Money and identity:** reconcile $161.61 / $146.92 / 9 lines / 8 purchase vs 9 hardware and four unpriced items; budget conditional on unknowns everywhere.
6. **Screen usability:** fit the real workbench/selection/issues in a room-context viewport; guided path, grouped warnings, one-click detail, responsive/125%/phone/keyboard checks.

It also requires the garage storage-bench primary conversation acceptance journey (three approaches, elicitation, follow-ups, external-agent bridge or explicitly authorized hosted provider), real manufacturer hinge/runner/drill evidence, Lowe’s/Home Depot evidence where accessible, shed/deck/masonry continuity, full regression/Windows qualification and a private review archive. **Do not push or merge during Round 9 unless explicitly authorized.** Use the canonical folder in place (`round-9` branch, isolated `data/round-9-candidate/` and `exports/round-9-candidate/`, port 8792+).

Historical rounds are in `docs/TIMELINE.md` and Git history. Current Round 8 state and evidence are in `docs/QUALIFICATION.md` and `docs/round-8/qualification/`.

## Active holds / blockers (not construction or release approval)

1. **Live hosted provider:** no authorized provider key is configured (`hasKey:false`). Hosted model behavior, tool reliability and credentials must be tested only with an explicitly authorized synthetic/owner-approved setup; local parser and loopback mocks cannot prove live AI.
2. **Under-stair frozen packet:** independent audit flags 2 `SPATIAL_DISCONNECTED` errors for the intentionally loose `Small measured bin` and parked removable `access-panel`. Either model supported storage/placement for loose items or keep this as a held design; do not suppress the audit.
3. **Physical/engineering:** manufacturer hardware identities, mounting, ratings, kinematics, saw mounting/conversion, framing/load paths/deflection, deck/masonry/ICF reinforcement, local jurisdiction/code/permits/site/wind/snow/seismic/soil, weather/flashing/WRB and real store stock/prices remain HUMAN/PHYSICAL HOLD.
4. **Environment limits:** physical printer/ruler calibration, actual Windows OS 125%/150% display scaling (emulated checks only), real touch hardware, full screen-reader/WCAG audit, abrupt power-loss/real ENOSPC hardware, cross-user DPAPI and full launcher end-to-end (avoid disturbing the current candidate) remain HOLD/PARTIAL.
5. **API polish:** stale preview / missing-preview commit refusals still return HTTP 500 with explicit conflict text (safe/non-committing); consider remapping to 409/404 in a future round while keeping tests aligned.
6. **Owner acceptance:** final visual/novice usability review and real field/measurement approval remain separate from automated verification.

## Future priorities

- Broaden field-measurement/as-built reconciliation, manufacturer-grounded hardware and construction detail depth without inventing approvals.
- Deeper procurement/store quoting and per-item availability while keeping sample/verified/unknown price statuses honest.
- Accessibility and real-device validation; richer offline/PWA and touch workflows.
- Keep the canonical-folder policy: future rounds stay in `C:\Users\Owner\Desktop\Projects\BuildWorks` using in-place branches and isolated `data/round-N-candidate` / `exports/round-N-candidate` folders; no Desktop sibling worktrees or copies elsewhere.
