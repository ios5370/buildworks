# Remaining work / holds

Historical rounds are in `docs/TIMELINE.md` and Git history. Current state and evidence are in `docs/QUALIFICATION.md` and `docs/round-8/qualification/`.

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
- Keep the canonical-folder policy: future rounds stay in `C:\Users\Owner\Desktop\BuildWorks` using in-place branches and isolated `data/round-N-candidate` / `exports/round-N-candidate` folders; no Desktop sibling worktrees.
