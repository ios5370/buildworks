# Round 8 guided design & browser UX

This patch changes the real BuildWorks workflow, not a prototype or a separate model backend.

## Measured design, with explicit intent

- A blank design is a genuine empty project. The guide starts by distinguishing starter room dimensions from field measurements and prioritizes the measured brief before adding a component. Existing projects retain direct Design controls.
- The guided brief accepts common imperial, mixed fraction and explicitly marked metric measurements, stores exact converted inches, and validates every field before preview. The atomic preview is a server-side staged model; commit creates one revision, discard retains the editable form but does not modify the project. A hard sheet-rip or owned-tool rule can only change deliberately.
- The next action uses actual geometry/check results and missing tools/unknowns; duplicate issue classes are grouped and the complete checks remain accessible. No design, purchase draft or report is represented as construction authorization. Empty designs are not shown as “all checks passed.”
- The guide links actual dimension editors, existing objects, material drafts, solver options, assembly, and conversation. The conversation is honestly identified as local keyword parser absent a configured live provider. A hypothetical request ('What if ...') opens a real, noncommitting model proposal; ordinary accepted edits remain normal changes. Both bind to the displayed exact project revision and input fingerprint.
- A visible Guide mode remains optional for experienced users. A compact Guide / 3D view / Results focus strip gives narrow screens room to use each tool; normal wide-screen arrangement remains. A real model-solid finder provides an alternative to pixel selection, and picking ignores drags, nonprimary pointer interactions and clipped objects. The guide points to actual measured issues rather than inventing generic advice.

## Other interaction correctness

- Number fields never round a saved fractional value merely on focus; invalid/nonfinite/empty values are rejected and no silent zero is committed.
- Modal focus returns to its trigger, Escape cancels, Tab stays inside. Narrow-screen conversation and project switching are accessible; selecting a project closes the overlay.
- Current analysis is obtained asynchronously from the authoritative backend and accepted only for matching project/revision/fingerprint, avoiding repeat heavy synchronous model calculations in rendering. A stale response or failure exposes an explicit refresh/retry. Mutation tracking prevents overlapping edits and project change during save, and disposes of irrelevant preview tokens.
- Portable checklist import preserves and validates the full revision-bound envelope; marks stale files rejected by the backend rather than silently importing ticks. Inventory application requires deliberate confirmation of actual stock deduction, forwards exact expected analysis binding, and does not represent planned material as cut or approved.
- Recovery text distinguishes an additional-purchase plan from an actual recovered/cut piece. Salvage requires actual positive measured length/width/thickness. Incomplete purchasing comparisons are not labeled as total savings.
- Motion range scans now keep the selected secondary motion fixed at its indicated position, and distinguish pose checking from sampled motion interval screening.
- Provider settings are saved before issuing credentials for the exact selected origin. Blocked origin binding is visible with recovery; it is not a silent local-parser fallback.

## Qualification

Real Playwright Chromium, isolated source data; exact evidence under `guide-evidence/`. Guided journey includes blank design, invalid measurement, preview/discard and atomic commit, component and obstacle operations, actual 3D part selection, undo/redo, materials, desktop/mobile focus, and noncommitting chat proposal on an independent seeded shed. No real credentials or personal data used. Host unit tests in `tests/round8-guided-brief.test.ts` cover parsing, conservative bound checks, exact field operations, atomic invalid edits, transport and error grouping.

This does not establish Windows GPU/touch/accessibility qualification, physical fit, site permit/structural approval, store availability, or model-provider behavior with live credentials. Windows owner/DeepSeek should review candidate with actual typical workstation resolution and 125%/150% zoom and physical project scenarios.

### Qualification results
- Guided brief host tests: 7/7.
- Guided browser journey: 27/27 on the final frozen source candidate. Includes explicit no-misleading-PASS status on empty design, compact project actions, genuine 3D canvas, what-if preview/discard and simulated connection-reset / deliberate same UUID retry.
- Round 2.2 complete browser matrix: 41/41, no browser console/page errors.
- Existing broad matrix: 53/54 on the initial run, no console/page errors. The sole failure checked a stale message ('saved offline' before recording any tick). Actual UI export and revision-bound reconciliation had passed. The test now checks persistence after editing, reloads the file, and verifies both tick states. Independent replay of the *actual exported frozen HTML*, opened directly from the local filesystem with no app server, at 390px width verified controls, truthful status before/after write, and persistent checked values after reload (see `portable-offline-recheck.json`). Initial run retained as evidence rather than relabeling it retrospectively.
